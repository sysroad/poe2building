# PoE 2 Builds · 한국어 데스크톱 앱

**이 프로젝트는 공개 오픈 소스인 [Path of Building Community Fork for PoE 2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/tree/v0.28.0) v0.28.0과 [PathOfBuilding-i18n](https://github.com/mibesr/PathOfBuilding-i18n/tree/pob-v0.2.2) pob-v0.2.2를 가져와 수정하고 재배포하는 비공식 버전입니다.**

Openarl이 시작한 Path of Building과 커뮤니티의 작업을 기반으로 합니다. 이 버전은 한국어 편집기 UI와 캐릭터 가져오기를 개선하고 카카오게임즈 계정 연동, 로컬 PoB 보관함, 오프라인 가이드와 DB 업데이트를 추가했습니다. 원본 프로젝트나 Grinding Gear Games의 공식 배포판이 아닙니다.

원본의 저작권 고지와 MIT 라이선스는 [Path of Building](notices/PathOfBuilding-PoE2.md)과 [PathOfBuilding-i18n](notices/PathOfBuilding-i18n.txt)에서 확인할 수 있습니다. 변경 내역은 [PoE 2 패치](pob-mac/poe2.patch), [i18n 및 macOS 패치](pob-mac/i18n-mac.patch), [앱 통합 코드](pob-mac/guide)에 공개합니다.

## 앱 구성

macOS Apple Silicon과 Windows x64를 지원합니다. 창 하나에서 보관함, PoB 편집기, 캐릭터 가져오기, 가이드를 전환합니다. 웹사이트 계정이나 서버가 필요하지 않습니다.

이 저장소는 앱 소스와 공통 가이드 원본을 함께 관리합니다. 개인 빌드, 인증 정보, 환경 설정과 배포 산출물은 Git에 포함하지 않습니다.

## 설치와 사용

**기존 0.0.1 사용자도 설치 파일을 다시 받아 주세요.** 탭 전환과 삭제 응답을 개선한 이번 교체판은 버전 번호가 같아 앱에서 업데이트 알림이 뜨지 않습니다. 앱을 종료한 뒤 교체하면 기존 보관함과 가이드 DB를 계속 사용할 수 있습니다.

1. [릴리스](https://github.com/sysroad/poe2building/releases/latest)에서 운영체제에 맞는 파일을 받습니다.
   - macOS Apple Silicon은 DMG를 열어 `Path of Building - PoE2 KR.app`을 응용 프로그램 폴더로 복사합니다. 개발용 ad hoc 서명이며 Apple 공증은 받지 않았습니다.
   - Windows x64는 ZIP 전체를 새 폴더에 압축 해제하고 `PoE2Builds.exe`를 실행합니다. 코드 서명이 없으며 [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)이 필요합니다.
2. 앱을 열면 보관함이 먼저 표시됩니다. 편집기와 보관함은 DB가 없어도 쓸 수 있습니다.
3. 공통 가이드는 앱을 열면 자동으로 준비됩니다. 첫 다운로드에는 인터넷이 필요합니다. 오프라인에서 처음 설치할 때는 `PoE2-Guide.sqlite`를 앱 옆에 두면 됩니다. 사진과 글, 스킬·패시브 검색은 오프라인에서 동작합니다. 외부 사이트, 동영상, 계정 인증과 GitHub 업데이트에는 인터넷이 필요합니다.
4. 보관함에서는 **XML 파일 가져오기**, **PoB 코드 붙여넣기**, **새 빌드** 중 하나를 선택합니다. 외부 파일은 복사하며 이름이 같으면 번호를 붙입니다. 다른 사이트의 공유 URL은 편집기의 가져오기 탭에서 지원하는 주소를 사용합니다.
5. 카드의 **정보 편집**에서 표시 이름, 리그, 주력 스킬, 작성자, 편집자, HTTPS 출처, 메모를 바꿉니다. 카드나 **편집기에서 열기**를 누르면 해당 XML을 엽니다. 레벨, 직업, 생명력 등은 저장한 PoB에서 읽습니다. 저장 전 다른 빌드로 교체하려면 확인을 거칩니다.

## 패시브 트리

- **1.0** 트리는 앱에 포함되어 처음부터 오프라인으로 사용할 수 있습니다.
- **0.1~0.5** 빌드를 열거나 비교·가져오기·버전 변환을 할 때 필요한 트리만 받습니다. 여러 트리가 있는 빌드는 각 버전을 준비한 뒤 엽니다. 버전별 최초 다운로드는 약 57~90 MB입니다.
- 다운로드 원본은 앱과 동일한 [PoB 엔진의 고정 커밋](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/tree/e149e23ace8f0af29a50b385d0703c28b3b74701/src/TreeData)입니다. 트리 파일 요청에는 사용자 빌드나 계정 토큰을 보내지 않습니다.
- 파일 크기와 SHA-256을 확인한 뒤 아래 사용자 폴더의 `TreeCache/버전/`에 저장합니다. 이후 오프라인에서도 열 수 있습니다. 취소하거나 실패하면 현재 빌드를 유지합니다. 다시 열면 빠졌거나 손상된 파일만 받습니다.
- macOS는 앱에 포함된 리소스를 직접 읽습니다. 이전 버전이 만든 사용자 폴더의 `src/` 복사본은 설치 표시와 원본 해시가 일치하는 파일만 한 번 정리합니다. 직접 바꾼 파일과 보관함은 유지합니다.

## 보관함과 백업

macOS에서는 `~/Library/Application Support/PathOfBuilding-i18n-PoE2-KR/`, Windows에서는 `%APPDATA%/PathOfBuilding-i18n-PoE2-KR/`에 저장합니다.

- `Builds/`와 하위 폴더의 PoE 2 XML을 하나의 보관함으로 읽습니다. 편집기의 저장 경로를 변경하면 그 폴더를 사용합니다. 외부에서 파일을 추가한 뒤 보관함을 다시 열거나 새로고침하세요.
- 새 보관함은 비어 있습니다. 추천 빌드와 외부 작성자 목록은 배포하지 않습니다. 기존 파일과 수정한 카드 정보는 그대로 유지합니다.
- 이름, 직업, 스킬 등으로 검색하고 리그·직업·전직 필터를 조합할 수 있습니다. 최근 저장순, 이름순, 레벨순을 지원합니다. 리그는 카드에서 편집한 값을 우선하며 정보가 없으면 ‘리그 미지정’으로 표시합니다.
- 표시 정보는 XML 옆의 숨김 파일 `.파일명.xml.pobinfo`에 보관합니다. 표시 이름을 바꿔도 파일명은 그대로입니다. 파일 관리자로 직접 이동하거나 이름을 바꿀 때는 숨김 파일도 함께 옮기세요. 백업은 숨김 파일을 포함한 전체 폴더를 복사하는 방식이 좋습니다.
- 보관함 카드나 편집기의 **다른 이름으로 저장** 옆에서 **삭제**를 누릅니다. 파일명을 확인한 뒤 **휴지통으로 이동**을 선택하면 XML과 카드 정보를 `PoB - 빌드명 (식별자)` 폴더에 담아 함께 옮깁니다. 휴지통에서 폴더를 복원한 뒤 보관함을 새로고침하면 하위 폴더에서 다시 표시됩니다. 편집기에 열어 둔 빌드는 메모리에 남고 다시 저장할 때 파일명을 선택합니다.
- 공통 가이드 DB와 패치는 위 파일들을 읽거나 변경하지 않습니다. 웹의 빌드 공략 목록, 개인 보관함 데이터, 사이트 로그인, 즐겨찾기, 방문 집계를 배포본에 넣지 않습니다.

## 캐릭터 가져오기

상단 **캐릭터 가져오기**에서 카카오게임즈 또는 글로벌 계정을 선택합니다. PoB의 OAuth 흐름과 PKCE를 사용하며 카카오 요청 범위는 캐릭터 조회입니다. 브라우저로 승인한 뒤 앱에서 캐릭터와 불러올 항목을 선택하고 저장합니다.

접근 토큰은 프로세스 메모리에서만 사용하며 로그아웃, 만료, 프로그램 종료 시 참조를 지웁니다. 갱신 토큰을 저장하거나 재사용하지 않습니다. 이 동작은 서버의 토큰 취소나 브라우저 로그아웃을 대신하지 않습니다. 모의 인증, 로컬 콜백과 샘플 캐릭터 가져오기를 검증했습니다. 실제 계정의 동의 화면부터 API 응답까지는 미검증이며 기존 PoB 클라이언트 등록을 사용하는 이 변형판에 대한 별도 승인도 확인되지 않았습니다.

## 빌드와 검증

### macOS

프로젝트 루트에서 실행합니다. Xcode 명령줄 도구, CMake, Ninja, pkg-config, Git, Node.js 22.13 이상, Python 3가 필요합니다. 최초 실행 시 의존성을 내려받습니다. 앱 버전은 0.0.1, PoB 엔진은 0.28.0입니다.

```sh
bash pob-mac/build.sh --version 2026.12.29.1
bash pob-mac/tests/run.sh
bash pob-mac/package.sh
(cd storage/pob-mac/dist && shasum -a 256 -c SHA256SUMS)
```

테스트는 로컬 루프백 포트를 사용합니다. 아래 GUI 테스트는 임시 사용자 폴더에서 전용 앱을 실행합니다. 배포본은 테스트 전용 모듈을 포함하지 않습니다.

```sh
bash pob-mac/compile-module.sh -DPOB_GUIDE_TEST
bash pob-mac/install.sh --test
python3 pob-mac/tests/gui.py
python3 pob-mac/tests/gui.py --legacy
python3 pob-mac/tests/tabs.py
```

`tabs.py`는 앱 안에서 보관함, 가이드, 캐릭터 가져오기를 순서대로 전환합니다. 첫 순회를 제외한 18회에 대해 요청부터 새 화면의 두 번째 `requestAnimationFrame` 콜백까지의 시간을 집계합니다. 실제 모니터에 표시된 시각이나 편집기 프레임 속도는 이 측정에 포함되지 않습니다.

PoB 엔진은 시작 시 연결 대상이 없는 패시브 노드에 경고를 출력합니다. 모든 수치의 게임 내 일치 여부는 검증하지 않았습니다.

### Windows x64

Git, Python 3.11 이상, Node.js 24, Rust stable MSVC x64, CMake, Visual Studio C++ 빌드 도구와 WebView2 Runtime이 있는 Windows에서 실행합니다. 최초 빌드는 고정한 SimpleGraphic 소스와 vcpkg 의존성을 받습니다. 엔진 빌드 스크립트나 패치가 바뀌면 런타임을 다시 빌드합니다.

```powershell
python pob-windows/package.py
```

Windows는 Rust와 Win32로 창과 탭을 관리합니다. 로컬 화면에는 WebView2를 사용하고 PoB 0.28.0의 Lua 계산과 인증 흐름을 유지합니다. .NET 설치는 필요하지 않습니다. 임시 프로필에서 보관함과 DB 패치를 검증합니다. 모의 인증으로 가져온 캐릭터를 바로 열 때와 저장 후 다시 열 때의 결과도 확인합니다. 실행 중 별도 창이 나타나거나 앱이 최소화되는지 감시하고, 휴지통 작업이 끝나기 전에 탭을 바꿀 수 있는지 검사합니다. 테스트용 Lua 파일은 배포 ZIP을 닫은 후 별도 실행 폴더에 추가합니다. 양쪽 패키지의 출력 위치는 `storage/pob-mac/dist/`입니다.

## 소스 구성

- `pob-windows/`에 Rust와 Win32, WebView2로 구성한 창, PoB 연결 코드, 빌드 도구가 있습니다.
- `pob-mac/desktop.patch`는 두 플랫폼의 입력 대기 방식과 편집기가 가려져 있을 때의 화면 갱신을 제어합니다. `windows-engine/embedded.patch`는 Windows 창을 앱에 연결하기 전까지 숨기고 최상위 창 기준으로 포커스를 확인합니다.
- `pob-mac/retina.patch`는 macOS에서 창 크기와 렌더링 픽셀 수를 동기화하고 스크린샷을 사용자 폴더에 저장합니다.
- `pob-mac/stage-trees.py`는 두 플랫폼에 동일한 1.0 트리와 구버전 파일 검증 목록을 만듭니다. `pob-mac/guide/treecache.lua`와 `treeworker.lua`가 버전 확인, 백그라운드 다운로드와 검증을 담당합니다.

- `pob-mac/guide/`에 창과 탭, 보관함, 편집기 테마, 캐릭터 가져오기, DB 로더가 있습니다.
- `pob-mac/pages/`에 로컬 가이드 화면과 보관함용 초상화가 있습니다. `node pob-mac/pack-ui.mjs`로 앱용 리소스를 준비합니다.
- `guide-data/`에 공통 가이드 글, 지도, 이미지와 버전별 검색 데이터가 있습니다. 검색 자료는 한 줄에 [키, 레코드] 하나를 담은 JSONL입니다. `node pob-mac/pack-db.mjs --version 2026.12.29.1`로 앱과 독립적으로 DB를 만듭니다. 별도 패키지 설치나 웹 서버가 필요하지 않습니다.

## 정보 DB와 변경분 배포

버전은 연도.월.일.차수 형식이며 같은 날에는 마지막 숫자를 올립니다. 이전 정식 DB를 별도로 보존하고 다음 배포 디렉터리를 지정합니다.

```sh
node pob-mac/pack-db.mjs --version 2026.12.29.2 \
  --base storage/pob-mac/dist/PoE2-Guide.sqlite \
  --out storage/pob-mac/next
```

공통 글은 장·문서 단위, 검색 자료는 항목 단위, 큰 리소스는 최대 256 KiB로 나눕니다. 이전 DB와 비교해 추가·교체·삭제할 조각만 `.poe2patch`에 기록합니다. 초기 배포에는 기준 DB가 없어 패치가 없습니다. 가이드 화면의 코드를 바꾸면 앱도 다시 빌드합니다.

소스와 공개 배포 대상은 [sysroad/poe2building](https://github.com/sysroad/poe2building)의 GitHub Releases입니다. 최신 정식 릴리스에 `updates.json`, 전체 DB, 생성한 변경분, 해당 버전의 DMG와 ZIP, 체크섬을 함께 두는 방식입니다. 앱은 [최신 업데이트 목록](https://github.com/sysroad/poe2building/releases/latest/download/updates.json)을 사용합니다. 로컬 빌드는 릴리스를 게시하지 않습니다. 공개 저장소 main 브랜치에서 배포를 명시한 커밋만 양쪽 빌드와 파일 검증 후 GitHub Actions로 게시됩니다.

시작할 때 기존 가이드를 우선 열고 백그라운드에서 새 버전을 확인합니다. 기준 버전과 내용 해시가 일치하는 패치가 있으면 우선 적용하며, 없으면 전체 DB를 받습니다. 파일 크기, SHA-256, 적용 후 버전과 내용 해시까지 검사한 임시 사본만 교체합니다. 실패하면 기존 가이드를 유지합니다. **업데이트**를 누르면 즉시 다시 확인하고 새 앱이 있을 때 릴리스 페이지를 안내합니다.

## 기반 프로젝트

- [PathOfBuilding-i18n](https://github.com/mibesr/PathOfBuilding-i18n) pob-v0.2.2
- [Path of Building Community PoE 2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/tag/v0.28.0) v0.28.0
- [PobTools 한국어 데이터](https://github.com/Hsiung-Shao/PobTools-zh/releases/tag/data-30) data-30

상위 프로젝트 라이선스는 `notices/`에 포함되어 있습니다. 게임 이미지·명칭·데이터는 각 권리자에게 귀속됩니다. 오픈 소스 코드 라이선스와 게임 자료 이용 조건은 별개이며 번역 데이터와 게임 자료의 별도 재배포 허가 여부는 확인되지 않았습니다.

소스 고정 버전과 한글 데이터 해시는 build.sh에 있습니다. 수정분은 i18n-mac.patch와 poe2.patch에 있으며 guide 폴더에는 Mac 창 연동, 보관함, DB 업데이트 코드가 있습니다.
