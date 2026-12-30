; InnoSetup 설치 스크립트
; 금일작업현황 관리 앱 - Embedded Python 배포

[Setup]
AppName=금일작업현황 관리
AppVersion=3.1.2
AppPublisher=Your Company
DefaultDirName={autopf}\WorkManagement
DefaultGroupName=금일작업현황 관리
OutputDir=dist\installer
OutputBaseFilename=WorkManagement_Setup_v3.1.2
Compression=lzma2/max
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
SetupIconFile=assets\icon.ico
UninstallDisplayIcon={app}\app\assets\icon.ico
WizardStyle=modern

[Languages]
Name: "korean"; MessagesFile: "compiler:Languages\Korean.isl"

[Tasks]
Name: "desktopicon"; Description: "바탕화면 아이콘 만들기"; GroupDescription: "추가 아이콘";

[Files]
; Embedded Python 런타임
Source: "build_embedded\python\*"; DestDir: "{app}\python"; Flags: ignoreversion recursesubdirs createallsubdirs

; 앱 소스코드 + 웹 리소스
Source: "build_embedded\app\src\*"; DestDir: "{app}\app\src"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "build_embedded\app\web\*"; DestDir: "{app}\app\web"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "build_embedded\app\PDM\*"; DestDir: "{app}\app\PDM"; Flags: ignoreversion recursesubdirs createallsubdirs
; PDF 읽기용 pypdf (순수 파이썬 - 패치만 적용한 PC 와 같은 방식으로 앱 폴더에서 불러온다)
Source: "build_embedded\app\vendor\*"; DestDir: "{app}\app\vendor"; Flags: ignoreversion recursesubdirs createallsubdirs

; 설정 파일 (최초 설치만 복사, 업데이트 후 사용자 설정 보존)
; 운영용 settings.json 은 토큰을 포함할 수 있으므로 설치본에 직접 포함하지 않는다.
Source: "build_embedded\app\config\*"; DestDir: "{app}\app\config"; Excludes: "settings.json"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs
Source: "build_embedded\app\config\settings.example.json"; DestDir: "{app}\app\config"; DestName: "settings.json"; Flags: onlyifdoesntexist

; 에셋 (로고 등)
Source: "build_embedded\app\assets\*"; DestDir: "{app}\app\assets"; Flags: ignoreversion recursesubdirs createallsubdirs skipifsourcedoesntexist

; 실행 스크립트
Source: "build_embedded\run.bat"; DestDir: "{app}"; Flags: ignoreversion
Source: "build_embedded\run_debug.bat"; DestDir: "{app}"; Flags: ignoreversion

; Microsoft Visual C++ 2015-2022 x64 런타임 (임시 폴더에만 풀고, 이 PC 에 없을 때만 [Run] 에서 설치한다)
; 임베디드 Python 의 C 확장(greenlet/gevent 등)이 msvcp140.dll 을 필요로 한다 — 없으면 앱이 아무 메시지 없이 안 뜬다.
; 파일은 build_embedded.bat 가 마이크로소프트 공식 주소에서 받아 build_embedded\redist 에 둔다.
Source: "build_embedded\redist\vc_redist.x64.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall skipifsourcedoesntexist; Check: VCRedistNeeded

[Dirs]
Name: "{app}\logs";          Permissions: users-full
Name: "{app}\data";          Permissions: users-full
Name: "{app}\app\src";       Permissions: users-full
Name: "{app}\app\web";       Permissions: users-full
Name: "{app}\app\PDM";       Permissions: users-full
Name: "{app}\app\data";      Permissions: users-full
Name: "{app}\app\patches";   Permissions: users-full
Name: "{app}\app\backups";   Permissions: users-full
Name: "{app}\app\config";    Permissions: users-full

[Icons]
; 시작 메뉴
Name: "{group}\금일작업현황 관리"; Filename: "{app}\python\pythonw.exe"; Parameters: """{app}\app\src\main.py"""; WorkingDir: "{app}"; IconFilename: "{app}\app\assets\icon.ico"; Comment: "금일작업현황 관리 앱"
Name: "{group}\제거"; Filename: "{uninstallexe}"

; 바탕화면 (선택)
Name: "{autodesktop}\금일작업현황 관리"; Filename: "{app}\python\pythonw.exe"; Parameters: """{app}\app\src\main.py"""; WorkingDir: "{app}"; IconFilename: "{app}\app\assets\icon.ico"; Tasks: desktopicon; Comment: "금일작업현황 관리 앱"

[Run]
; VC++ 런타임이 없는 PC 에서만 설치. 설치 프로그램이 일반 권한이라 shellexec 로 UAC(관리자 승인)를 띄워 실행한다.
Filename: "{tmp}\vc_redist.x64.exe"; Parameters: "/install /quiet /norestart"; StatusMsg: "Microsoft Visual C++ 런타임을 설치하는 중... (관리자 승인 창이 뜨면 '예'를 눌러 주세요)"; Flags: shellexec waituntilterminated; Check: VCRedistReady
; 설치 후 실행 옵션
Filename: "{app}\python\pythonw.exe"; Parameters: """{app}\app\src\main.py"""; WorkingDir: "{app}"; Description: "금일작업현황 관리 실행"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{app}\logs"
Type: filesandordirs; Name: "{app}\data"
Type: filesandordirs; Name: "{app}\__pycache__"

[Code]
// x64 VC++ 2015-2022 런타임이 설치돼 있는지 (VS 2015~2022 가 같은 키를 공유한다)
function VCRedistInstalled(): Boolean;
var
  Installed: Cardinal;
begin
  Result := RegQueryDWordValue(HKLM64, 'SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\X64', 'Installed', Installed) and (Installed = 1);
end;

function VCRedistNeeded(): Boolean;
begin
  Result := not VCRedistInstalled();
end;

// 필요한데 설치파일이 빌드에 포함되지 않았으면 조용히 건너뛴다 (그 경우 build_embedded.bat 의 다운로드 단계를 확인)
function VCRedistReady(): Boolean;
begin
  Result := VCRedistNeeded() and FileExists(ExpandConstant('{tmp}\vc_redist.x64.exe'));
end;
