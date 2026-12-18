import asyncio
import io
import json
import numpy as np
from typing import Optional
from PIL import Image
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pathlib import Path
from fastapi.responses import RedirectResponse


app = FastAPI()

from ai_client import (
    AIClientError,
    ColorizeCancelledError,
    colorize_line_art,
    generate_color_explanation,
)
from color_logic import generate_palettes
from image_proc import image_to_base64_data_url, prepare_image
from database import (
    STORAGE_DIR,
    save_image_file,
    insert_history,
    get_user_histories,
    get_history_by_id,
    update_save_flag,
    cleanup_storage_and_histories,
    ensure_user_and_ui_tables,
    register_user,
    authenticate_user,
    get_user_ui_settings,
    update_user_ui_settings,
    update_username,       # ← 追加
    update_user_password,
)

app = FastAPI(title="Color Adviser API")

# フロントエンド（Live ServerやローカルHTML）からの通信を許可するCORS設定
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 保存した履歴画像（/kcs/xxx.png）をブラウザから表示できるように静的配信する
app.mount("/kcs", StaticFiles(directory=str(STORAGE_DIR)), name="kcs")


@app.get("/")
def root():
    return RedirectResponse(url="/html/login.html")


@app.post("/api/palette")
async def create_palette(
    main_color: str = Form(..., description="メインカラー（例: #FF130A）"),
    image: Optional[UploadFile] = File(None, description="検証用の線画画像（任意）"),
):
    has_transparency = False
    processed_image_url = None

    if image is not None:
        try:
            image_bytes = await image.read()
            processed_img, has_transparency = prepare_image(image_bytes)
            processed_image_url = image_to_base64_data_url(processed_img)
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"画像の読み込みに失敗しました: {str(e)}")

    try:
        palettes = generate_palettes(main_color)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"カラーコードの形式が不正です: {str(e)}")

    return {
        "main_color": main_color.upper(),
        "palettes": palettes,
        "has_transparency": has_transparency,
        "processed_image": processed_image_url,
    }


def validate_line_art(img: Image.Image, max_color_ratio: float = 0.02):
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.int16)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]

    opaque_mask = a > 128
    total_opaque = int(np.sum(opaque_mask))
    if total_opaque == 0:
        raise HTTPException(status_code=400, detail="画像が空（すべて透明）です。線画をアップロードしてください。")

    max_rgb = np.maximum(np.maximum(r, g), b)
    min_rgb = np.minimum(np.minimum(r, g), b)
    diff = max_rgb - min_rgb

    colored_pixels = int(np.sum((diff > 25) & opaque_mask))
    if (colored_pixels / total_opaque) > max_color_ratio:
        raise HTTPException(
            status_code=400,
            detail="すでに色が塗られている画像は彩色できません。白と黒の線画画像をアップロードしてください。"
        )


@app.post("/api/colorize")
async def colorize_image(
    request: Request,
    image: UploadFile = File(..., description="線画画像ファイル"),
    colors: str = Form(..., description='選択パレットのJSON配列文字列（例: ["#FF130A", "#0AF6FF", "#0AFF8E"]）'),
    theme: str = Form("", description="希望のイメージ・雰囲気"),
):
    # パレットのJSONパース
    try:
        parsed_colors = json.loads(colors)
        if not isinstance(parsed_colors, list) or len(parsed_colors) == 0:
            raise ValueError
    except Exception:
        parsed_colors = [c.strip() for c in colors.split(",") if c.strip()]
        if not parsed_colors:
            raise HTTPException(status_code=400, detail="カラーパレットの指定が不正です。")

    # 画像読み込み・白背景合成
    try:
        image_bytes = await image.read()
        raw_img = Image.open(io.BytesIO(image_bytes))
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"画像データの読み込みに失敗しました: {str(e)}")

    # ★ ここで白黒線画かどうか検証（着色済みならエラーメッセージ付きで即ブロック）
    validate_line_art(raw_img)

    try:
        base_img, has_transparency = prepare_image(image_bytes)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"画像データの処理に失敗しました: {str(e)}")

    # ブラウザのキャンセル状態（切断）をバックグラウンドで監視するフラグ
    cancelled_flag = False
    loop = asyncio.get_running_loop()

    async def watch_disconnect():
        nonlocal cancelled_flag
        while not cancelled_flag:
            if await request.is_disconnected():
                cancelled_flag = True
                print("[INFO] クライアントからキャンセルされたため、AI彩色を中断します。")
                break
            await asyncio.sleep(0.3)

    watcher_task = asyncio.create_task(watch_disconnect())

    try:
        # 重いAI処理を別スレッドで実行しつつ、キャンセル時は即中断
        explanation = await loop.run_in_executor(
            None, generate_color_explanation, parsed_colors, theme
        )
        if cancelled_flag:
            raise ColorizeCancelledError()

        colored_img = await loop.run_in_executor(
            None,
            lambda: colorize_line_art(
                base_img, parsed_colors, theme, should_cancel=lambda: cancelled_flag
            ),
        )
    except ColorizeCancelledError:
        return {"status": "cancelled"}
    except AIClientError as e:
        raise HTTPException(status_code=502, detail=str(e))
    finally:
        cancelled_flag = True
        watcher_task.cancel()

    # 画像をディスクに保存し、MariaDBのhistoriesテーブルへ登録
    history_id = None
    try:
        orig_path = save_image_file(raw_img, "image")
        line_path = save_image_file(base_img, "line")
        result_path = save_image_file(colored_img, "result")

        history_id = insert_history(
            user_id=120001,
            original_image_path=orig_path,
            colored_image_path=result_path,
            transparent_image_path=line_path,
            theme_text=theme,
            colors=parsed_colors,
            explanation=explanation,
            palette=parsed_colors,
            save_flag=False,
        )

        cleanup_storage_and_histories()

    except Exception as e:
        print(f"[WARNING] 履歴のDB保存に失敗しました: {e}")

    return {
        "history_id": history_id,
        "explanation": explanation,
        "colored_image": image_to_base64_data_url(colored_img),
        "used_colors": parsed_colors,
        "has_transparency": has_transparency,
    }


# 履歴一覧取得API（historylist.html 用）
@app.get("/api/histories")
async def api_get_histories(user_id: int = 120001, saved_only: bool = False):
    try:
        histories = get_user_histories(user_id=user_id, saved_only=saved_only)
        return {"histories": histories}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"履歴の取得に失敗しました: {str(e)}")


# 履歴1件詳細取得API（history.html?id=○○ 用）
@app.get("/api/histories/{history_id}")
async def api_get_history_detail(history_id: int):
    try:
        item = get_history_by_id(history_id=history_id)
        if not item:
            raise HTTPException(status_code=404, detail="履歴が見つかりません")
        return item
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"履歴詳細の取得に失敗しました: {str(e)}")


# お気に入り（保存フラグ）切り替えAPI
@app.patch("/api/histories/{history_id}/save")
async def api_toggle_save_history(history_id: int, save_flag: bool):
    try:
        updated = update_save_flag(history_id=history_id, save_flag=save_flag)
        if not updated:
            raise HTTPException(status_code=404, detail="対象の履歴が見つかりません")
        return {"history_id": history_id, "save_flag": save_flag}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"保存状態の更新に失敗しました: {str(e)}")


from database import (
    STORAGE_DIR,
    save_image_file,
    insert_history,
    get_user_histories,
    get_history_by_id,
    update_save_flag,
    cleanup_storage_and_histories,  # ← 追加
)

@app.on_event("startup")
def run_initial_storage_cleanup():
    cleanup_storage_and_histories()

@app.on_event("startup")
def run_startup_tasks():
    ensure_user_and_ui_tables()
    cleanup_storage_and_histories()


@app.post("/api/register")
async def api_register(
    username: str = Form(...),
    password: str = Form(...),
):
    username = username.strip()
    if not username or len(username) > 50:
        raise HTTPException(status_code=400, detail="ユーザ名は1〜50文字で入力してください。")
    if len(password) < 4:
        raise HTTPException(status_code=400, detail="パスワードは4文字以上で入力してください。")

    try:
        user = register_user(username, password)
        return {"status": "ok", "user": user}
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))


@app.post("/api/login")
async def api_login(
    username: str = Form(...),
    password: str = Form(...),
):
    user = authenticate_user(username.strip(), password)
    if not user:
        raise HTTPException(status_code=401, detail="ユーザ名またはパスワードが正しくありません。")
    return {"status": "ok", "user": user}


@app.get("/api/users/{user_id}/settings")
async def api_get_user_settings(user_id: int):
    return get_user_ui_settings(user_id)


@app.patch("/api/users/{user_id}/settings")
async def api_update_user_settings(
    user_id: int,
    font_size: Optional[int] = None,
    theme: Optional[bool] = None,
    p_type_output: Optional[bool] = None,
    d_type_output: Optional[bool] = None,
):
    return update_user_ui_settings(
        user_id=user_id,
        font_size=font_size,
        theme=theme,
        p_type_output=p_type_output,
        d_type_output=d_type_output,
    )


@app.patch("/api/users/{user_id}/profile")
async def api_update_user_profile(
    user_id: int,
    username: Optional[str] = Form(None),
    new_password: Optional[str] = Form(None),
):
    result = {}
    if username is not None:
        cleaned = username.strip()
        if not cleaned or len(cleaned) > 50:
            raise HTTPException(status_code=400, detail="ユーザー名は1〜50文字で入力してください。")
        try:
            result["username"] = update_username(user_id, cleaned)
        except ValueError as e:
            raise HTTPException(status_code=409, detail=str(e))

    if new_password is not None:
        if len(new_password) < 4:
            raise HTTPException(status_code=400, detail="パスワードは4文字以上で入力してください。")
        update_user_password(user_id, new_password)
        result["password_updated"] = True

    return {"status": "ok", **result}


# プロジェクトルート（html/, css/, js/, static/ など）を配信（必ずすべてのAPIルートの最後に配置）
BASE_DIR = Path(__file__).resolve().parent.parent
app.mount("/", StaticFiles(directory=str(BASE_DIR), html=True), name="frontend")