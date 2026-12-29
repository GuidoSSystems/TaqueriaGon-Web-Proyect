#!/usr/bin/env bash
set -e

cd "$(dirname "$0")"

echo "=== Iniciando Taqueria Gon (Modo Produccion Rapido) ==="
docker compose up -d basededatos backend phpmyadmin

# Si no existe dist/, compilar primero
if [ ! -d "./frontend/dist" ]; then
  echo "Compilando frontend por primera vez..."
  docker compose run --rm --no-deps frontend npm run build
fi

# Reiniciar contenedor preview en puerto 5173
docker rm -f taqueriagon-frontend-preview >/dev/null 2>&1 || true
docker compose stop frontend >/dev/null 2>&1 || true
docker compose run -d --rm --name taqueriagon-frontend-preview -p 5173:5173 --no-deps frontend npm run preview

# Iniciar puente bajo demanda para botón "Enlazar" de impresoras en Configuración
pkill -f "auto-impresoras.sh" >/dev/null 2>&1 || true
pkill -f "puente-impresoras.sh" >/dev/null 2>&1 || true
nohup ./puente-impresoras.sh >/tmp/taqueria-impresoras.log 2>&1 < /dev/null &

IP=$(hostname -I | awk '{print $1}')
HOST=$(hostname)
echo ""
echo "=== Taqueria Gon LISTO ==="
echo "  En esta PC:     http://localhost:5173"
echo "  En telefonos:   http://${IP}:5173"
echo "  Por nombre:     http://${HOST,,}.local:5173"
echo "  phpMyAdmin:     http://localhost:8080"
