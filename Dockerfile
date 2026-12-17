FROM python:3.11-slim

WORKDIR /app

# 画像処理・PyTorch・OpenCV等に必要なシステムライブラリ
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

# 依存ライブラリをインストール
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# アプリ本体をコピー
COPY . .

# Hugging Face Spaces はデフォルトでポート 7860 を使う
ENV PORT=7860
EXPOSE 7860

# backend/main.py を起動（Hugging Face の固定ユーザー権限対応）
RUN mkdir -p /app/kcs && chmod -R 777 /app
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "7860"]