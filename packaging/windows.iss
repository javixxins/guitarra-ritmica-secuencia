; Instalador de Windows (Inno Setup 6). Se compila en GitHub Actions:
;   iscc /DAppVersion=1.0.0 packaging\windows.iss
#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif
#define AppName "Guitarra Rítmica Secuencia"
#define AppExe "Guitarra Ritmica Secuencia.exe"

[Setup]
AppId={{6B0E3C1A-6F4B-4C55-9C2E-8E7A3D5B9F21}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=Guitarra Rítmica Secuencia
DefaultDirName={localappdata}\Programs\Guitarra Ritmica Secuencia
DefaultGroupName={#AppName}
PrivilegesRequired=lowest
OutputDir=..\dist
OutputBaseFilename=GuitarraRitmicaSecuencia-{#AppVersion}-Windows-Setup
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\{#AppExe}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "..\dist\Guitarra Ritmica Secuencia\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExe}"
Name: "{group}\Desinstalar {#AppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExe}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#AppExe}"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent
