FROM python:3.15-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY main.py .
RUN mkdir /data
ENV DB_PATH=/data/oki.db
CMD ["fastapi", "run", "main.py", "--port", "8000"]
