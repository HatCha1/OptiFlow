FROM node:24-slim AS ui
WORKDIR /build
COPY web/package*.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM python:3.12-slim AS backend
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY optiflow/ optiflow/

FROM backend AS test
COPY requirements-dev.txt .
RUN pip install --no-cache-dir -r requirements-dev.txt
COPY tests/ tests/
CMD ["python","-m","pytest","-q","-p","no:cacheprovider"]

FROM backend AS runtime
COPY --from=ui /build/dist ./web/dist
USER 65534
EXPOSE 8000
CMD ["python","-m","uvicorn","optiflow.api:app","--host","0.0.0.0","--port","8000"]
