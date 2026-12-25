#!/bin/bash
# Dựng APK bằng công cụ gốc của Android SDK, không cần Gradle hay Android Studio.
# Cần: JDK 17 trở lên, ANDROID_HOME có platforms;android-35 và build-tools;35.0.1.
# Khoá ký: đặt KEYSTORE và KEYSTORE_PASS_FILE. Không đặt thì ký bằng khoá thử tạm thời.
set -euo pipefail
cd "$(dirname "$0")"
VERSION_NAME="${VERSION_NAME:-1.0.0}"; VERSION_CODE="${VERSION_CODE:-1}"
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"; BT="$SDK/build-tools/35.0.1"; JAR="$SDK/platforms/android-35/android.jar"
rm -rf build; mkdir -p build/{assets,gen,classes,dex,res}
cp ../index.html build/assets/; cp -R ../icons build/assets/
"$BT/aapt2" compile --dir res -o build/res/res.zip
"$BT/aapt2" link -I "$JAR" --manifest AndroidManifest.xml -A build/assets --java build/gen \
  --min-sdk-version 26 --target-sdk-version 35 --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  -o build/base.apk build/res/res.zip
javac --release 17 -Xlint:-options -cp "$JAR" -d build/classes $(find src build/gen -name '*.java')
"$BT/d8" --release --min-api 26 --lib "$JAR" --output build/dex $(find build/classes -name '*.class')
(cd build/dex && zip -q ../base.apk classes.dex)
"$BT/zipalign" -f -p 4 build/base.apk build/aligned.apk
if [ -z "${KEYSTORE:-}" ]; then
  echo "Chưa có KEYSTORE: ký bằng khoá thử, chỉ để tự cài thử."
  KEYSTORE=build/test.jks; KEYSTORE_PASS_FILE=build/test.pass; echo "test-only" > "$KEYSTORE_PASS_FILE"
  keytool -genkeypair -keystore "$KEYSTORE" -storepass:file "$KEYSTORE_PASS_FILE" -alias app -keyalg RSA -keysize 2048 -validity 365 -dname "CN=Test" 2>/dev/null
fi
OUT="build/pixel-weather-$VERSION_NAME.apk"
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass "file:$KEYSTORE_PASS_FILE" --out "$OUT" build/aligned.apk
"$BT/apksigner" verify --min-sdk-version 26 "$OUT"
ls -l "$OUT" | awk '{print $NF, $5, "byte"}'
