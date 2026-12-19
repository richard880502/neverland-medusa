#!/usr/bin/env python3
"""把 Medusa 套件升到新版本，同時讓 package-lock.json 維持原本的套件位置。

為什麼需要：@medusajs 套件之間用「完全相同版本」互相宣告 peer dependency。
只改 package.json 再跑 `npm install`，npm 會把新版裝進
apps/backend/node_modules（舊版還佔著最上層），結果後台介面找不到
`@medusajs/types`、`medusa build` 失敗；`npm dedupe` 則會順便動到幾十個
無關的套件。這支腳本直接用 npm registry 上各套件的正式資料，把鎖定檔裡
的 @medusajs 項目原地換成新版，其他套件一個都不動。

用法（在 repo 根目錄）：

    python3 scripts/bump-medusa-lock.py 2.24.0 2.24.1 --ui 4.3.3:4.3.4
    rm -rf node_modules apps/*/node_modules
    npm install          # 驗證鎖定檔並安裝；鎖定檔不該再有其他變動

`--ui` 是 @medusajs/ui 的舊版:新版，它的版號自成一套；新版號看
`npm view @medusajs/dashboard@<新版> dependencies`。細節見 docs/deploy.md。
"""
import argparse
import json
import re
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

MANIFESTS = ("package.json", "apps/backend/package.json", "apps/storefront/package.json")
WORKSPACES = (("", MANIFESTS[0]), ("apps/backend", MANIFESTS[1]), ("apps/storefront", MANIFESTS[2]))
LOCK = "package-lock.json"
MANIFEST_FIELDS = (
    "dependencies", "optionalDependencies", "peerDependencies",
    "peerDependenciesMeta", "bin", "engines", "os", "cpu",
)
LOCK_FLAGS = ("dev", "optional", "devOptional", "peer")


def bump_manifests(old, new, ui):
    for path in MANIFESTS:
        text = open(path, encoding="utf-8").read()
        text = re.sub(
            r'("@medusajs/[a-z0-9-]+": )"%s"' % re.escape(old), r'\1"%s"' % new, text
        )
        if ui:
            text = text.replace('"@medusajs/ui": "%s"' % ui[0], '"@medusajs/ui": "%s"' % ui[1])
        open(path, "w", encoding="utf-8").write(text)


def fetch_manifest(name_version):
    name, version = name_version
    url = "https://registry.npmjs.org/%s/%s" % (urllib.parse.quote(name, safe="@"), version)
    with urllib.request.urlopen(url, timeout=60) as response:
        return name_version, json.load(response)


def lock_entry(old_entry, name, version, manifest):
    entry = {
        "version": version,
        "resolved": manifest["dist"]["tarball"],
        "integrity": manifest["dist"]["integrity"],
    }
    for flag in LOCK_FLAGS:
        if flag in old_entry:
            entry[flag] = old_entry[flag]
    scripts = manifest.get("scripts") or {}
    if manifest.get("hasInstallScript") or scripts.keys() & {"preinstall", "install", "postinstall"}:
        entry["hasInstallScript"] = True
    if isinstance(manifest.get("license"), str):
        entry["license"] = manifest["license"]
    for field in MANIFEST_FIELDS:
        value = manifest.get(field)
        if field == "bin" and isinstance(value, str):
            value = {name.split("/")[-1]: value}
        if value:
            entry[field] = value
    return entry


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("old", help="目前的 Medusa 版本，例如 2.24.0")
    parser.add_argument("new", help="要升到的版本，例如 2.24.1")
    parser.add_argument("--ui", help="@medusajs/ui 的 舊版:新版，例如 4.3.3:4.3.4")
    args = parser.parse_args()
    ui = tuple(args.ui.split(":")) if args.ui else None

    bump_manifests(args.old, args.new, ui)

    lock = json.load(open(LOCK, encoding="utf-8"))
    packages = lock["packages"]
    targets = {}
    for key, entry in packages.items():
        if "node_modules/" not in key:
            continue
        name = key.split("node_modules/")[-1]
        if not name.startswith("@medusajs/"):
            continue
        if entry.get("version") == args.old:
            targets[key] = (name, args.new)
        elif ui and name == "@medusajs/ui" and entry.get("version") == ui[0]:
            targets[key] = (name, ui[1])

    with ThreadPoolExecutor(8) as pool:
        manifests = dict(pool.map(fetch_manifest, sorted(set(targets.values()))))
    for key, name_version in targets.items():
        packages[key] = lock_entry(packages[key], *name_version, manifests[name_version])

    # 鎖定檔裡記錄的根目錄與各 app 的相依版本，要跟 package.json 一致
    for workspace, path in WORKSPACES:
        manifest = json.load(open(path, encoding="utf-8"))
        for field in ("dependencies", "devDependencies"):
            for dep in packages[workspace].get(field, {}):
                if dep in manifest.get(field, {}):
                    packages[workspace][field][dep] = manifest[field][dep]

    with open(LOCK, "w", encoding="utf-8") as handle:
        json.dump(lock, handle, indent=2, ensure_ascii=False)
        handle.write("\n")

    left = [k for k, e in packages.items() if "@medusajs/" in k and e.get("version") == args.old]
    print("已改寫 %d 個鎖定檔項目。" % len(targets))
    if left:
        print("仍停在 %s 的項目（請檢查）：" % args.old, left)


if __name__ == "__main__":
    main()
