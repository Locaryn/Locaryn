#!/usr/bin/env bash
# Dépose le service et la CLI là où Tauri va les chercher pour les embarquer
# avec l'application (`bundle.externalBin` dans tauri.conf.json).
#
# Pourquoi ils voyagent avec l'application : la case « serveur partagé » lance
# `locaryn-daemon` posé à côté de l'exécutable (apps/desktop/src-tauri/src/
# server_mode.rs). Sans ces fichiers, la fonction ne peut qu'annoncer un service
# introuvable — et l'installation ne donne pas non plus la commande `locaryn`.
#
# Le même script sert à la CI et à la release, pour que les deux ne puissent pas
# diverger : la CI compile en debug (il s'agit seulement de vérifier que tout
# tient debout), la release en release.
#
#   bash scripts/stage-desktop-sidecars.sh              # release, cible hôte
#   PROFILE=debug bash scripts/stage-desktop-sidecars.sh
#   UNIVERSAL=1 bash scripts/stage-desktop-sidecars.sh  # macOS, bundle universel
#   TARGET=aarch64-pc-windows-msvc bash scripts/stage-desktop-sidecars.sh
#                                                       # compilation croisée

set -euo pipefail

cd "$(dirname "$0")/.."

profile="${PROFILE:-release}"
out="apps/desktop/src-tauri/binaries"
mkdir -p "$out"

# Ou cargo depose ce qu'il compile. `target/` en dur cassait des qu'on
# redirigeait la cible — un cache d'integration continue, un arbre de travail
# detache, une verification en parallele : `cp` ne trouvait rien et le script
# s'arretait la, apres avoir tout compile pour rien.
cible="${CARGO_TARGET_DIR:-target}"

flags=()
subdir="debug"
if [ "$profile" = "release" ]; then
  flags+=(--release)
  subdir="release"
fi

# Le service embarque l'interface pour navigateur (services/daemon/build.rs) :
# la compiler d'abord, et refuser de partir sans elle.
pnpm --dir apps/web build
export LOCARYN_WEB_REQUIS=1

ext=""
case "$(uname -s)" in
  MINGW* | MSYS* | CYGWIN*) ext=".exe" ;;
esac

if [ "${UNIVERSAL:-0}" = "1" ]; then
  # Le bundle macOS est universel : ses compagnons doivent l'être aussi, sinon
  # la moitié des Mac trouve un binaire qu'ils ne savent pas exécuter.
  cargo build "${flags[@]}" --target x86_64-apple-darwin -p locaryn-daemon -p locaryn-cli -p locaryn-server
  cargo build "${flags[@]}" --target aarch64-apple-darwin -p locaryn-daemon -p locaryn-cli -p locaryn-server
  for bin in locaryn-daemon locaryn locaryn-server; do
    # Tauri compile l'application une fois par architecture avant de fusionner :
    # chacune de ces compilations réclame le compagnon portant *son* triplet, et
    # c'est seulement l'empaquetage qui demande la version universelle. Il faut
    # donc les trois noms, pas seulement le dernier.
    for triple in x86_64-apple-darwin aarch64-apple-darwin; do
      cp "$cible/$triple/$subdir/$bin" "$out/$bin-$triple"
      chmod +x "$out/$bin-$triple"
    done
    lipo -create \
      "$cible/x86_64-apple-darwin/$subdir/$bin" \
      "$cible/aarch64-apple-darwin/$subdir/$bin" \
      -output "$out/$bin-universal-apple-darwin"
    chmod +x "$out/$bin-universal-apple-darwin"
  done
elif [ -n "${TARGET:-}" ]; then
  # Compilation croisée (Windows ARM64 depuis un runner x64) : Tauri réclame
  # les compagnons sous le triplet de la cible, pas celui de l'hôte.
  cargo build "${flags[@]}" --target "$TARGET" -p locaryn-daemon -p locaryn-cli -p locaryn-server
  for bin in locaryn-daemon locaryn locaryn-server; do
    cp "$cible/$TARGET/$subdir/$bin$ext" "$out/$bin-$TARGET$ext"
  done
else
  cargo build "${flags[@]}" -p locaryn-daemon -p locaryn-cli -p locaryn-server
  triple=$(rustc -vV | sed -n 's/^host: //p')
  for bin in locaryn-daemon locaryn locaryn-server; do
    cp "$cible/$subdir/$bin$ext" "$out/$bin-$triple$ext"
  done
fi

ls -l "$out"
