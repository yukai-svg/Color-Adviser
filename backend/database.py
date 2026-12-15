import os
import json
import uuid
from pathlib import Path
from dotenv import load_dotenv
import pymysql
from pymysql.cursors import DictCursor
from PIL import Image
import hashlib
import hmac
import secrets
import ssl


load_dotenv()

# 画像保存ディレクトリ（プロジェクト直下の static/kcs に保存し、URLパスとして /kcs/... を返す）
STORAGE_DIR = Path.home() / "color_adviser_storage" / "kcs"
STORAGE_DIR.mkdir(parents=True, exist_ok=True)


def get_db_connection():
    host = os.getenv("DB_HOST", "localhost")
    port = int(os.getenv("DB_PORT", 3306))
    
    # ローカル環境以外（TiDB Cloudなど）の場合はSSLを有効化
    ssl_config = None
    if host not in ("localhost", "127.0.0.1"):
        ssl_config = {"ssl": ssl.create_default_context()}

    return pymysql.connect(
        host=host,
        port=port,
        user=os.getenv("DB_USER", "root"),
        password=os.getenv("DB_PASSWORD", ""),
        database=os.getenv("DB_NAME", "color_adviser"),
        charset="utf8mb4",
        cursorclass=DictCursor,
        autocommit=False,
        ssl=ssl_config,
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


def _hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return f"{salt}${dk.hex()}"


def _verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt, expected_hex = stored_hash.split("$", 1)
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
        return hmac.compare_digest(dk.hex(), expected_hex)
    except Exception:
        return False


def ensure_user_and_ui_tables() -> None:
    """7.1.1 ユーザ管理テーブル と 7.1.4 UI設定テーブル がなければ自動作成する"""
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            # 7.1.1 ユーザ管理テーブル
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    user_id INT AUTO_INCREMENT PRIMARY KEY,
                    username VARCHAR(50) NOT NULL UNIQUE,
                    password VARCHAR(255) NOT NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
                )
                """
            )
            # 7.1.4 UI設定テーブル
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS ui_settings (
                    user_id INT PRIMARY KEY,
                    font_size INT(1) NOT NULL DEFAULT 1,
                    theme BOOLEAN NOT NULL DEFAULT TRUE,
                    p_type_output BOOLEAN NOT NULL DEFAULT FALSE,
                    d_type_output BOOLEAN NOT NULL DEFAULT FALSE,
                    CONSTRAINT fk_ui_settings_user
                        FOREIGN KEY (user_id) REFERENCES users(user_id)
                        ON DELETE CASCADE
                )
                """
            )
        conn.commit()
    finally:
        conn.close()


def get_user_ui_settings(user_id: int) -> dict:
    """7.1.4 UI設定テーブルから指定ユーザの設定を取得する"""
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT font_size, theme, p_type_output, d_type_output
                FROM ui_settings
                WHERE user_id = %s
                """,
                (user_id,),
            )
            row = cursor.fetchone()
            if not row:
                # レコード未作成の場合は設計書のデフォルト値を作成して返す
                cursor.execute("INSERT IGNORE INTO ui_settings (user_id) VALUES (%s)", (user_id,))
                conn.commit()
                return {
                    "font_size": 1,
                    "theme": True,
                    "p_type_output": False,
                    "d_type_output": False,
                }
            return {
                "font_size": int(row["font_size"]),
                "theme": bool(row["theme"]),
                "p_type_output": bool(row["p_type_output"]),
                "d_type_output": bool(row["d_type_output"]),
            }
    finally:
        conn.close()


def update_user_ui_settings(
    user_id: int,
    font_size: int | None = None,
    theme: bool | None = None,
    p_type_output: bool | None = None,
    d_type_output: bool | None = None,
) -> dict:
    """7.1.4 UI設定テーブルを更新する"""
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("INSERT IGNORE INTO ui_settings (user_id) VALUES (%s)", (user_id,))
            if font_size is not None:
                cursor.execute("UPDATE ui_settings SET font_size = %s WHERE user_id = %s", (font_size, user_id))
            if theme is not None:
                cursor.execute("UPDATE ui_settings SET theme = %s WHERE user_id = %s", (theme, user_id))
            if p_type_output is not None:
                cursor.execute("UPDATE ui_settings SET p_type_output = %s WHERE user_id = %s", (p_type_output, user_id))
            if d_type_output is not None:
                cursor.execute("UPDATE ui_settings SET d_type_output = %s WHERE user_id = %s", (d_type_output, user_id))
        conn.commit()
        return get_user_ui_settings(user_id)
    finally:
        conn.close()


def register_user(username: str, password: str) -> dict:
    """新規ユーザ登録＋UI設定初期レコード作成"""
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT user_id FROM users WHERE username = %s", (username,))
            if cursor.fetchone():
                raise ValueError("そのユーザ名はすでに使われています。")

            hashed = _hash_password(password)
            cursor.execute(
                "INSERT INTO users (username, password) VALUES (%s, %s)",
                (username, hashed),
            )
            user_id = cursor.lastrowid
            cursor.execute("INSERT INTO ui_settings (user_id) VALUES (%s)", (user_id,))
        conn.commit()
        return {
            "user_id": user_id,
            "username": username,
            "ui_settings": {
                "font_size": 1,
                "theme": True,
                "p_type_output": False,
                "d_type_output": False,
            },
        }
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def authenticate_user(username: str, password: str) -> dict | None:
    """ログイン認証。成功時はユーザ情報とUI設定を返す"""
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT user_id, username, password FROM users WHERE username = %s",
                (username,),
            )
            row = cursor.fetchone()
            if not row or not _verify_password(password, row["password"]):
                return None

        ui_settings = get_user_ui_settings(row["user_id"])
        return {
            "user_id": row["user_id"],
            "username": row["username"],
            "ui_settings": ui_settings,
        }
    finally:
        conn.close()

def update_username(user_id: int, new_username: str) -> str:
    """ユーザー名を変更する（一意制約チェック付き）"""
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT user_id FROM users WHERE username = %s AND user_id != %s",
                (new_username, user_id),
            )
            if cursor.fetchone():
                raise ValueError("そのユーザー名はすでに使用されています。")

            cursor.execute(
                "UPDATE users SET username = %s WHERE user_id = %s",
                (new_username, user_id),
            )
        conn.commit()
        return new_username
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def update_user_password(user_id: int, new_password: str) -> None:
    """パスワードをハッシュ化して更新する"""
    conn = get_db_connection()
    try:
        hashed = _hash_password(new_password)
        with conn.cursor() as cursor:
            cursor.execute(
                "UPDATE users SET password = %s WHERE user_id = %s",
                (hashed, user_id),
            )
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()