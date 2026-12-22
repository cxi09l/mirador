/** The release of cua-driver (MIT, github.com/trycua/cua) Mirador is pinned to. */
export const DRIVER_VERSION = "0.84.1";

const RELEASE_URL = `https://github.com/trycua/cua/releases/download/cua-driver-rs-v${DRIVER_VERSION}/`;

const MAC_EXECUTABLE = "CuaDriver.app/Contents/MacOS/cua-driver";

/** One system's archive of a release, and where its program is once unpacked. */
export interface DriverPackage {
  version: string;
  file: string;
  url: string;
  size: number;
  sha256: string;
  /** How many folders the archive puts above its files. */
  topFolders: 0 | 1;
  executable: string;
}

const pinned = (target: string, size: number, sha256: string, topFolders: 0 | 1, executable: string): DriverPackage => {
  const file = `cua-driver-rs-${DRIVER_VERSION}-${target}`;
  return { version: DRIVER_VERSION, file, url: `${RELEASE_URL}${file}`, size, sha256, topFolders, executable };
};

const PACKAGES = new Map<string, DriverPackage>([
  ["darwin-arm64", pinned("darwin-arm64-cli.tar.gz", 13_646_213, "2f5b54610ee9d72e81e377697edba34b207c2c7d22b84fbf6c9efbe4cbec4748", 1, MAC_EXECUTABLE)],
  ["linux-arm64", pinned("linux-arm64-cli.tar.gz", 16_685_578, "b7ced7288514e351677306f69f4d261762056e3980b40a90fc1e1d716a8b184d", 0, "cua-driver")],
  ["linux-x64", pinned("linux-x86_64-cli.tar.gz", 17_736_541, "bbf2727b15ca95eb37f37786846131b0d09938eb154af7414913735228f8c3da", 0, "cua-driver")],
  ["win32-x64", pinned("windows-x86_64-cli.zip", 23_081_584, "31780f43beae61b25a8f20d0af99fb7e19c0fcfd016c5ff9d08211d3a161f4a7", 1, "cua-driver.exe")],
]);

export const driverPackage = (platform: NodeJS.Platform, arch: string) => PACKAGES.get(`${platform}-${arch}`) ?? null;
