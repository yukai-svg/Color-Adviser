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