#!/usr/bin/env python3
"""Resumable, checksum-verified WPvivid transfer between Zeabur services."""

import argparse
import concurrent.futures
import hashlib
import json
import os
import pathlib
import subprocess
import tempfile
import time
import urllib.parse
import urllib.request
import uuid


CHUNK_SIZE = 20 * 1024 * 1024
API_BASE = "https://api.zeabur.com"
USER_AGENT = "Zeabur-CLI/2.0 Neverland-Migration"


def token():
    configured = os.environ.get("ZEABUR_TOKEN")
    if configured:
        return configured
    return subprocess.check_output(
        ["security", "find-generic-password", "-s", "zeabur-api-token", "-w"],
        text=True,
    ).strip()


def request_with_retry(request_factory, attempts=4, timeout=300):
    last_error = None
    for attempt in range(1, attempts + 1):
        try:
            return urllib.request.urlopen(request_factory(), timeout=timeout)
        except Exception as error:
            last_error = error
            if attempt == attempts:
                raise
            print(f"request failed ({attempt}/{attempts}): {error}; retrying", flush=True)
            time.sleep(attempt * 2)
    raise last_error


def download_to_chunks(url, headers, local_dir, filename, source_size, attempts=4):
    """Download a file and reject silent early EOFs from the file API."""
    last_error = None
    for attempt in range(1, attempts + 1):
        for stale_chunk in local_dir.glob(f"{filename}.chunk*"):
            stale_chunk.unlink()
        digest = hashlib.sha256()
        chunks = []
        total = 0

        def factory():
            return urllib.request.Request(url, headers=headers)

        try:
            with request_with_retry(factory) as response:
                header_size = int(response.headers.get("content-length") or 0)
                index = 0
                while True:
                    data = response.read(CHUNK_SIZE)
                    if not data:
                        break
                    digest.update(data)
                    total += len(data)
                    chunk_path = local_dir / f"{filename}.chunk{index:03d}"
                    chunk_path.write_bytes(data)
                    chunks.append(chunk_path)
                    index += 1
                    print(
                        f"downloaded {filename}: {total}/{source_size} bytes ({len(chunks)} chunks)",
                        flush=True,
                    )
            if header_size and total != header_size:
                raise RuntimeError(
                    f"HTTP size mismatch for {filename}: {total} != {header_size}"
                )
            if total != source_size:
                raise RuntimeError(
                    f"source size mismatch for {filename}: {total} != {source_size}"
                )
            return chunks, total, digest.hexdigest()
        except Exception as error:
            last_error = error
            if attempt == attempts:
                raise
            print(
                f"incomplete download ({attempt}/{attempts}) for {filename}: {error}; retrying",
                flush=True,
            )
            time.sleep(attempt * 2)
    raise last_error


def multipart_body(path, environment, filename, data):
    boundary = f"----Neverland{uuid.uuid4().hex}"
    body = []
    for name, value in (("path", path), ("environment", environment)):
        body.append(
            (
                f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"'
                f"\r\n\r\n{value}\r\n"
            ).encode()
        )
    body.extend(
        [
            (
                f'--{boundary}\r\nContent-Disposition: form-data; name="file"; '
                f'filename="{filename}"\r\nContent-Type: application/octet-stream\r\n\r\n'
            ).encode(),
            data,
            b"\r\n",
            f"--{boundary}--\r\n".encode(),
        ]
    )
    return boundary, b"".join(body)


def upload_chunk(api_url, headers, environment, remote_path, chunk_path):
    data = chunk_path.read_bytes()

    def factory():
        boundary, body = multipart_body(remote_path, environment, chunk_path.name, data)
        return urllib.request.Request(
            api_url,
            data=body,
            method="POST",
            headers={**headers, "Content-Type": f"multipart/form-data; boundary={boundary}"},
        )

    with request_with_retry(factory) as response:
        if response.status != 200:
            raise RuntimeError(f"upload failed for {chunk_path.name}: HTTP {response.status}")


def service_exec(service, environment, command):
    result = subprocess.run(
        [
            "npx",
            "--yes",
            "zeabur@latest",
            "service",
            "exec",
            "--id",
            service,
            "--env-id",
            environment,
            "--",
            "sh",
            "-lc",
            command,
        ],
        check=True,
        text=True,
        capture_output=True,
    )
    return result.stdout.strip()


def save_state(path, state):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(state, indent=2) + "\n")
    os.replace(temporary, path)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source-project", required=True)
    parser.add_argument("--source-service", required=True)
    parser.add_argument("--source-environment", required=True)
    parser.add_argument("--target-project", required=True)
    parser.add_argument("--target-service", required=True)
    parser.add_argument("--target-environment", required=True)
    parser.add_argument("--backup-prefix", required=True)
    parser.add_argument("--parts", type=int, required=True)
    parser.add_argument("--state", type=pathlib.Path, required=True)
    args = parser.parse_args()

    auth_headers = {"Authorization": f"Bearer {token()}", "User-Agent": USER_AGENT}
    source_dir = "/var/www/html/wp-content/wpvividbackups"
    target_dir = "/var/www/html/wp-content/wpvividbackups"
    chunk_dir = "/var/www/html/wp-content/.migration-tmp/chunks"
    upload_url = (
        f"{API_BASE}/projects/{args.target_project}/services/{args.target_service}/files"
    )
    state = json.loads(args.state.read_text()) if args.state.exists() else {"files": {}}

    service_exec(
        args.target_service,
        args.target_environment,
        f"mkdir -p '{target_dir}' '{chunk_dir}' && chown -R www-data:www-data '{target_dir}' /var/www/html/wp-content/.migration-tmp",
    )

    for part in range(1, args.parts + 1):
        filename = f"{args.backup_prefix}.part{part:03d}.zip"
        record = state["files"].get(filename, {})
        source_info = service_exec(
            args.source_service,
            args.source_environment,
            f"wc -c '{source_dir}/{filename}' && sha256sum '{source_dir}/{filename}'",
        )
        source_lines = [line.strip() for line in source_info.splitlines() if line.strip()]
        source_size = int(source_lines[-2].split()[0])
        source_sha256 = source_lines[-1].split()[0]
        if (
            record.get("verified")
            and record.get("size") == source_size
            and record.get("sha256") == source_sha256
        ):
            print(f"skip verified {filename}", flush=True)
            continue
        if record.get("verified"):
            print(
                f"repair stale verification {filename}: "
                f"{record.get('size')}/{record.get('sha256')} != "
                f"{source_size}/{source_sha256}",
                flush=True,
            )

        remote_source = f"{source_dir}/{filename}"
        source_url = (
            f"{API_BASE}/projects/{args.source_project}/services/{args.source_service}/files?"
            + urllib.parse.urlencode(
                {"path": remote_source, "environment": args.source_environment}
            )
        )
        with tempfile.TemporaryDirectory(prefix="neverland-wpvivid-") as temporary:
            local_dir = pathlib.Path(temporary)
            chunks, size, source_hash = download_to_chunks(
                source_url, auth_headers, local_dir, filename, source_size
            )
            if source_hash != source_sha256:
                raise RuntimeError(
                    f"source hash mismatch for {filename}: {source_hash} != {source_sha256}"
                )
            with concurrent.futures.ThreadPoolExecutor(max_workers=3) as executor:
                uploads = {
                    executor.submit(
                        upload_chunk,
                        upload_url,
                        auth_headers,
                        args.target_environment,
                        f"{chunk_dir}/{chunk_path.name}",
                        chunk_path,
                    ): index
                    for index, chunk_path in enumerate(chunks)
                }
                completed = 0
                for future in concurrent.futures.as_completed(uploads):
                    future.result()
                    completed += 1
                    print(
                        f"uploaded {filename}: {completed}/{len(chunks)} chunks",
                        flush=True,
                    )

            remote_hash_output = service_exec(
                args.target_service,
                args.target_environment,
                f"cat '{chunk_dir}/{filename}.chunk'* > '{target_dir}/{filename}' && chown www-data:www-data '{target_dir}/{filename}' && wc -c '{target_dir}/{filename}' && sha256sum '{target_dir}/{filename}'",
            )
            lines = [line.strip() for line in remote_hash_output.splitlines() if line.strip()]
            remote_size = int(lines[-2].split()[0])
            remote_hash = lines[-1].split()[0]
            if remote_size != size or remote_hash != source_hash:
                raise RuntimeError(
                    f"remote verification failed for {filename}: {remote_size}/{remote_hash} != {size}/{source_hash}"
                )

        state["files"][filename] = {
            "size": size,
            "sha256": source_hash,
            "chunks": len(chunks),
            "verified": True,
            "verified_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }
        save_state(args.state, state)
        print(f"verified {filename}: {size} bytes {source_hash}", flush=True)

    print(f"all {args.parts} backup parts transferred and verified", flush=True)


if __name__ == "__main__":
    main()
