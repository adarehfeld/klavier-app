#!/bin/bash
# Richtet das Backend bei Google Cloud ein oder bringt es auf den neuesten Stand.
# Voraussetzung: gcloud auth login, und ein Rechnungskonto ist angelegt.
# Darf mehrmals laufen: Vorhandenes bleibt erhalten.
set -euo pipefail
cd "$(dirname "$0")"

REGION=europe-west1
DIENST=klavier-noten
PRIVAT=../privat
HERKUNFT="https://$(gh api user -q .login | tr '[:upper:]' '[:lower:]').github.io,http://localhost:5173"
umask 077

# Projektname merken, damit ein zweiter Lauf dasselbe Projekt nimmt
[ -f $PRIVAT/google-projekt.txt ] || echo "klavier-noten-$(openssl rand -hex 3)" > $PRIVAT/google-projekt.txt
PROJEKT=$(cat $PRIVAT/google-projekt.txt)
# Die Abrechnung hat ein Anfragelimit, das alle gcloud-Nutzer teilen
wiederhole() { for pause in 20 40 60 0; do "$@" && return; [ $pause = 0 ] || sleep $pause; done; return 1; }
g() { gcloud --quiet --project="$PROJEKT" "$@"; }

KONTO=${RECHNUNGSKONTO:-$(wiederhole gcloud billing accounts list --filter=open=true --format='value(name.basename())')}
[ "$(echo "$KONTO" | grep -c .)" = 1 ] || { echo "Genau ein offenes Rechnungskonto nötig, gefunden: ${KONTO:-keins}"; exit 1; }

echo "1/6 Projekt $PROJEKT"
gcloud projects describe "$PROJEKT" >/dev/null 2>&1 || gcloud projects create "$PROJEKT" --name="Klavier Noten"
wiederhole gcloud billing projects link "$PROJEKT" --billing-account="$KONTO" >/dev/null

echo "2/6 Google-Dienste einschalten"
g services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com billingbudgets.googleapis.com

echo "3/6 Kostenwarnung ab 1"
NUMMER=$(gcloud projects describe "$PROJEKT" --format='value(projectNumber)')
if [ -z "$(wiederhole g billing budgets list --billing-account="$KONTO" --filter='displayName="Klavier 1"' --format='value(name)')" ]; then
  g billing budgets create --billing-account="$KONTO" --display-name="Klavier 1" --budget-amount=1 \
    --filter-projects="projects/$NUMMER" --threshold-rule=percent=0.5 --threshold-rule=percent=1.0 >/dev/null
fi

echo "4/6 Geheimer Schlüssel"
[ -f $PRIVAT/schluessel.txt ] || openssl rand -hex 24 | tr -d '\n' > $PRIVAT/schluessel.txt
g secrets describe schluessel >/dev/null 2>&1 || g secrets create schluessel --data-file=$PRIVAT/schluessel.txt

# Eigene Kennung für den Dienst, die nur den Schlüssel lesen darf
KENNUNG="dienst@$PROJEKT.iam.gserviceaccount.com"
g iam service-accounts describe "$KENNUNG" >/dev/null 2>&1 || { g iam service-accounts create dienst; sleep 10; }
g secrets add-iam-policy-binding schluessel --member="serviceAccount:$KENNUNG" \
  --role=roles/secretmanager.secretAccessor >/dev/null

echo "5/6 Bauen und starten"
g artifacts repositories describe klavier --location=$REGION >/dev/null 2>&1 ||
  g artifacts repositories create klavier --location=$REGION --repository-format=docker
echo '[{"name":"alte weg","action":{"type":"Delete"},"condition":{"olderThan":"1d"}},{"name":"neueste behalten","action":{"type":"Keep"},"mostRecentVersions":{"keepCount":1}}]' > $PRIVAT/aufraeumen.json
g artifacts repositories set-cleanup-policies klavier --location=$REGION --policy=$PRIVAT/aufraeumen.json --no-dry-run >/dev/null
BILD="$REGION-docker.pkg.dev/$PROJEKT/klavier/$DIENST"
g builds submit --tag "$BILD" --timeout=30m .
# Von außen erreichbar, weil die App nur den Schlüssel kennt. Ohne Schlüssel antwortet der Dienst nicht.
g run deploy $DIENST --image="$BILD" --region=$REGION --service-account="$KENNUNG" \
  --allow-unauthenticated --cpu=6 --memory=8Gi --concurrency=4 --min-instances=0 --max-instances=1 \
  --timeout=300 --cpu-boost --execution-environment=gen2 --set-secrets=SCHLUESSEL=schluessel:latest \
  --set-env-vars="^;^HERKUNFT=$HERKUNFT;KERNE=6;OMP_NUM_THREADS=6"

echo "6/6 Prüfen"
g run services describe $DIENST --region=$REGION --format='value(status.url)' > $PRIVAT/adresse.txt
printf '{"adresse":"%s","schluessel":"%s"}' "$(cat $PRIVAT/adresse.txt)" "$(cat $PRIVAT/schluessel.txt)" > $PRIVAT/klavier-zugang.json
curl -fsS -H "X-Schluessel: $(cat $PRIVAT/schluessel.txt)" "$(cat $PRIVAT/adresse.txt)/bereit"
echo
echo "Fertig. Zugang für das iPad: privat/klavier-zugang.json"
