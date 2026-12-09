import os
import json
import uuid
from pathlib import Path
from dotenv import load_dotenv
import pymysql
from pymysql.cursors import DictCursor
from PIL import Image

load_dotenv()

# 画像保存ディレクトリ（プロジェクト直下の static/kcs に保存し、URLパスとして /kcs/... を返す）
STORAGE_DIR = Path.home() / "color_adviser_storage" / "kcs"
STORAGE_DIR.mkdir(parents=True, exist_ok=True)


def get_db_connection():
    return pymysql.connect(
        host=os.getenv("DB_HOST", "localhost"),
        port=int(os.getenv("DB_PORT", 3306)),
        user=os.getenv("DB_USER", "root"),
        password=os.getenv("DB_PASSWORD", ""),
        database=os.getenv("DB_NAME", "color_adviser"),
        charset="utf8mb4",
        cursorclass=DictCursor,
        autocommit=False,
    )


def save_image_file(img: Image.Image, prefix: str) -> str:
    """PIL画像をディスクに保存し、設計書形式のパス（/kcs/xxx.png）を返す"""
    filename = f"{prefix}_{uuid.uuid4().hex[:12]}.png"
    save_path = STORAGE_DIR / filename
    img.save(save_path, format="PNG")
    return f"/kcs/{filename}"


def insert_history(
    user_id: int,
    original_image_path: str,
    colored_image_path: str,
    transparent_image_path: str,
    theme_text: str | None,
    colors: list[str],
    explanation: str,
    protan_image_path: str | None = None,
    deutan_image_path: str | None = None,
    palette: list[str] | None = None,
    save_flag: bool = False,
) -> int:
    """履歴保存テーブルに1件登録し、採番された history_id を返す"""
    main_color = colors[0] if len(colors) >= 1 else "#000000"
    sub_color = colors[1] if len(colors) >= 2 else None
    accent_color = colors[2] if len(colors) >= 3 else None

    sql = """
    INSERT INTO histories (
        user_id, original_image_path, colored_image_path, transparent_image_path,
        protan_image_path, deutan_image_path, theme_text,
        main_color, sub_color, accent_color, palette, explanation, save_flag
    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
    """
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                sql,
                (
                    user_id,
                    original_image_path,
                    colored_image_path,
                    transparent_image_path,
                    protan_image_path,
                    deutan_image_path,
                    theme_text if theme_text else None,
                    main_color,
                    sub_color,
                    accent_color,
                    json.dumps(palette) if palette else None,
                    explanation,
                    save_flag,
                ),
            )
            new_id = cursor.lastrowid
        conn.commit()
        return new_id
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def get_user_histories(user_id: int, saved_only: bool = False) -> list[dict]:
    """ユーザーの履歴一覧を新しい順に取得する"""
    sql = "SELECT * FROM histories WHERE user_id = %s"
    params: list = [user_id]
    if saved_only:
        sql += " AND save_flag = TRUE"
    sql += " ORDER BY used_at DESC, history_id DESC"

    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(sql, params)
            rows = cursor.fetchall()
            for row in rows:
                if isinstance(row.get("palette"), str):
                    row["palette"] = json.loads(row["palette"])
                if row.get("used_at"):
                    row["used_at"] = row["used_at"].strftime("%Y-%m-%d %H:%M:%S")
            return rows
    finally:
        conn.close()


def get_history_by_id(history_id: int) -> dict | None:
    """履歴IDを指定して1件だけ取得する"""
    sql = "SELECT * FROM histories WHERE history_id = %s"
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(sql, (history_id,))
            row = cursor.fetchone()
            if not row:
                return None
            if isinstance(row.get("palette"), str):
                row["palette"] = json.loads(row["palette"])
            if row.get("used_at"):
                row["used_at"] = row["used_at"].strftime("%Y-%m-%d %H:%M:%S")
            return row
    finally:
        conn.close()


def update_save_flag(history_id: int, save_flag: bool) -> bool:
    """お気に入り保存フラグ（save_flag）を切り替える"""
    sql = "UPDATE histories SET save_flag = %s WHERE history_id = %s"
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            affected = cursor.execute(sql, (save_flag, history_id))
        conn.commit()
        return affected > 0
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


import os
from pathlib import Path

# クレンジング設定（必要に応じて数値を変更できます）
RETENTION_DAYS = 30            # 保存期間（日）
MAX_NON_FAVORITE_COUNT = 50   # お気に入り以外の最大保持件数（FIFO上限）


def _delete_kcs_file(web_path: str | None) -> bool:
    """
    '/kcs/xxxx.png' 形式のパスを受け取り、STORAGE_DIR 内の実ファイルを削除する
    """
    if not web_path:
        return False
    filename = Path(web_path).name  # パストラバーサル防止のためファイル名のみ抽出
    target_path = STORAGE_DIR / filename
    try:
        if target_path.is_file():
            target_path.unlink()
            return True
    except Exception as e:
        print(f"[WARNING] 画像ファイルの削除に失敗しました ({target_path}): {e}")
    return False


def cleanup_storage_and_histories(
    retention_days: int = RETENTION_DAYS,
    max_count: int = MAX_NON_FAVORITE_COUNT,
) -> dict:
    """
    ストレージクレンジング機能（お気に入りは保護）:
      1. save_flag = FALSE かつ retention_days 日以上経過した履歴を削除
      2. 残った save_flag = FALSE の履歴が max_count 件を超えていれば、古い順（FIFO）に超過分を削除
    """
    conn = get_db_connection()
    deleted_records = 0
    deleted_files = 0

    try:
        with conn.cursor() as cursor:
            # 1. 30日以上経過した「お気に入り以外」の履歴を取得
            cursor.execute(
                """
                SELECT history_id, original_image_path, colored_image_path, transparent_image_path
                FROM histories
                WHERE (save_flag = FALSE OR save_flag = 0 OR save_flag IS NULL)
                  AND used_at < (NOW() - INTERVAL %s DAY)
                """,
                (retention_days,),
            )
            expired_rows = list(cursor.fetchall())

            # 2. 期限切れを除いた残りの「お気に入り以外」の履歴を古い順（FIFO）で取得
            cursor.execute(
                """
                SELECT history_id, original_image_path, colored_image_path, transparent_image_path
                FROM histories
                WHERE (save_flag = FALSE OR save_flag = 0 OR save_flag IS NULL)
                  AND used_at >= (NOW() - INTERVAL %s DAY)
                ORDER BY used_at ASC, history_id ASC
                """,
                (retention_days,),
            )
            active_non_fav_rows = list(cursor.fetchall())

            # 上限件数を超えている場合、先頭（＝最も古いレコード）から超過分を抽出
            overflow_rows = []
            if len(active_non_fav_rows) > max_count:
                overflow_count = len(active_non_fav_rows) - max_count
                overflow_rows = active_non_fav_rows[:overflow_count]

            # 削除対象を統合（重複排除）
            targets_map = {}
            for row in expired_rows + overflow_rows:
                targets_map[row["history_id"]] = row

            if not targets_map:
                return {"deleted_records": 0, "deleted_files": 0}

            # お気に入りで使われている画像パス一覧を取得（万が一の共有パス誤削除を防止）
            cursor.execute(
                """
                SELECT original_image_path, colored_image_path, transparent_image_path
                FROM histories
                WHERE save_flag = TRUE OR save_flag = 1
                """
            )
            protected_paths = set()
            for fav in cursor.fetchall():
                protected_paths.update(
                    filter(
                        None,
                        [
                            fav.get("original_image_path"),
                            fav.get("colored_image_path"),
                            fav.get("transparent_image_path"),
                        ],
                    )
                )

            # 画像ファイル削除 ＆ DBレコード削除
            target_ids = []
            for history_id, row in targets_map.items():
                for col in ("original_image_path", "colored_image_path", "transparent_image_path"):
                    file_path = row.get(col)
                    if file_path and file_path not in protected_paths:
                        if _delete_kcs_file(file_path):
                            deleted_files += 1
                target_ids.append(history_id)

            placeholders = ", ".join(["%s"] * len(target_ids))
            cursor.execute(
                f"DELETE FROM histories WHERE history_id IN ({placeholders}) AND (save_flag = FALSE OR save_flag = 0 OR save_flag IS NULL)",
                tuple(target_ids),
            )
            deleted_records = cursor.rowcount

        conn.commit()
        if deleted_records > 0:
            print(
                f"[INFO] ストレージクレンジング完了: 履歴 {deleted_records}件 / 画像ファイル {deleted_files}枚を削除しました。"
            )
        return {"deleted_records": deleted_records, "deleted_files": deleted_files}

    except Exception as e:
        conn.rollback()
        print(f"[WARNING] ストレージクレンジング中にエラーが発生しました: {e}")
        return {"deleted_records": 0, "deleted_files": 0}
    finally:
        conn.close()