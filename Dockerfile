FROM node:24-alpine AS site
WORKDIR /site
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.15-slim
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/main.py .
COPY --from=site /site/dist ./static
RUN mkdir /data
CMD ["sh", "-c", "fastapi run main.py --port ${PORT:-8000}"]
