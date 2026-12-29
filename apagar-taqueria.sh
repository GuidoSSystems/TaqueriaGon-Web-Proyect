#!/usr/bin/env bash
set -e

cd "$(dirname "$0")"

mkdir -p backups
FECHA=$(date +"%Y-%m-%d_%H-%M")
BACKUP_FILE="backups/taqueriadb_${FECHA}.sql"

echo "=== Creando respaldo de la base de datos en ${BACKUP_FILE} ==="
if docker ps --format '{{.Names}}' | grep -q "basededatos"; then
  docker compose exec -T basededatos mysqldump --default-character-set=utf8mb4 -uroot -prootpassword taqueriadb > "${BACKUP_FILE}"
  echo "Respaldo guardado correctamente ($(du -h "${BACKUP_FILE}" | cut -f1))."
else
  echo "Aviso: MySQL ya estaba detenido; se omitio el respaldo."
fi

echo "=== Deteniendo contenedores de forma segura (sin borrar datos) ==="
docker rm -f taqueriagon-frontend-preview >/dev/null 2>&1 || true
docker compose stop

echo ""
echo "=== Listo! Ya puedes apagar tu PC con total seguridad. ==="
