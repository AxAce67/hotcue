FROM python:3.14-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./
# Newer versions of yt-dlp are installed here while the service runs.
RUN mkdir -p /data/yt-dlp && chown -R nobody /data
VOLUME /data
USER nobody
ENV PYTHONUNBUFFERED=1 HOME=/tmp XDG_CACHE_HOME=/tmp YTDLP_UPDATE_DIR=/data/yt-dlp PYTHONPATH=/data/yt-dlp/current
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8080"]
