; Compiled by scripts/package.cjs with Inno Setup 6.3 or newer.
[Setup]
AppId=io.github.slldyd2077.lumadesk
AppName=LumaDesk
AppVersion={#Version}
AppPublisher=LumaDesk contributors
AppPublisherURL=https://github.com/Slldyd2077/LumaDesk
AppSupportURL=https://github.com/Slldyd2077/LumaDesk/issues
DefaultDirName={localappdata}\Programs\LumaDesk
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
DisableProgramGroupPage=yes
DisableDirPage=yes
OutputBaseFilename=LumaDesk-Setup-x64
SetupIconFile={#AppIcon}
UninstallDisplayIcon={app}\LumaDesk.exe
WizardStyle=modern
Compression=lzma2/fast
SolidCompression=yes
ChangesAssociations=yes
RestartApplications=no
SetupMutex=Global\io.github.slldyd2077.lumadesk.install.v1

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
#if FileExists(AddBackslash(CompilerPath) + "Languages\ChineseSimplified.isl")
Name: "chinesesimplified"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"
#endif

[Files]
Source: "{#Source}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\LumaDesk"; Filename: "{app}\LumaDesk.exe"; WorkingDir: "{app}"; AppUserModelID: "io.github.slldyd2077.lumadesk"
Name: "{userdesktop}\LumaDesk"; Filename: "{app}\LumaDesk.exe"; WorkingDir: "{app}"; AppUserModelID: "io.github.slldyd2077.lumadesk"

[Registry]
Root: HKCU; Subkey: "Software\Classes\lumadesk"; ValueType: string; ValueName: ""; ValueData: "URL:LumaDesk invitation"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\lumadesk"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\lumadesk\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: """{app}\LumaDesk.exe"",0"
Root: HKCU; Subkey: "Software\Classes\lumadesk\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\LumaDesk.exe"" -- ""%1"""
