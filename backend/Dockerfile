FROM python:3.12-slim
WORKDIR /app
ENV ORT_DISABLE_TELEMETRY=1 PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY erkennung erkennung
# Alle Modelle schon beim Bauen laden, damit der Dienst später nichts nachlädt
RUN python -c "from homr.main import download_weights; download_weights(False, False, False)" > /dev/null \
 && python -c "from erkennung.zeichen import ZiffernLeser; ZiffernLeser()"
COPY dienst.py .
RUN useradd dienst
USER dienst
CMD ["python", "dienst.py"]
