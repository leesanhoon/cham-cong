#!/usr/bin/env bash
# Chờ build EAS xong → tải APK về DATA_DIR/downloads (thay file cũ một cách nguyên tử) → ghi version.
# Dùng: eas-publish.sh <buildId>
set -u
cd ~/projects/cham-cong/apps/mobile
export EXPO_TOKEN=$(cat ../../.secrets/expo-token)
ID=$1
DL=~/projects/cham-cong/apps/api/data/downloads
for i in $(seq 1 120); do
  npx -y eas-cli@latest build:view "$ID" --json > "$TMPDIR/eas-$ID.json" 2>/dev/null
  S=$(python3 -c 'import sys,json;print(json.load(open(sys.argv[1]))["status"])' "$TMPDIR/eas-$ID.json" 2>/dev/null)
  case "$S" in
    FINISHED)
      URL=$(python3 -c 'import sys,json;d=json.load(open(sys.argv[1]));print(d["artifacts"]["buildUrl"])' "$TMPDIR/eas-$ID.json")
      VER=$(python3 -c 'import sys,json;d=json.load(open(sys.argv[1]));print(json.dumps({"version":d.get("appVersion"),"build":int(d.get("appBuildVersion") or 0),"date":d["completedAt"][:10]}))' "$TMPDIR/eas-$ID.json")
      curl -sfL -o "$DL/.cham-cong.apk.new" "$URL" || { echo "DOWNLOAD FAILED $URL"; exit 1; }
      file "$DL/.cham-cong.apk.new" | grep -q "Android package" || { echo "NOT AN APK"; exit 1; }
      mv -f "$DL/.cham-cong.apk.new" "$DL/cham-cong.apk"
      echo "$VER" > "$DL/cham-cong.json"
      echo "PUBLISHED $VER $(du -h "$DL/cham-cong.apk" | cut -f1) from $URL"
      exit 0;;
    ERRORED|CANCELED) echo "BUILD $S"; python3 -c 'import sys,json;print(json.load(open(sys.argv[1])).get("error"))' "$TMPDIR/eas-$ID.json"; exit 1;;
  esac
  sleep 30
done
echo "TIMEOUT last=$S"; exit 2
