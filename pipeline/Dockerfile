# Position pipeline. Stockfish 18 gets installed here in M2.
FROM python:3.12-slim
WORKDIR /pipeline
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
ENTRYPOINT ["python", "-m", "evalio_pipeline"]
