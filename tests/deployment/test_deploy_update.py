"""Exercise release scripts with shell functions only, without Docker or a registry."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[2]
BASH = "C:/Program Files/Git/bin/bash.exe" if os.name == "nt" else shutil.which("bash")
IMAGE = "example/app"
WEB = f"MODELSHOT_IMAGE={IMAGE}:latest"
EXPORT = f"CREATION_EXPORT_IMAGE={IMAGE}:export-latest"
RENDER = f"ANIMATION_RENDER_IMAGE={IMAGE}:animation-render-latest"
KEY = "ANIMATION_RENDER_KEY=" + "k" * 36
HEALTHY = "postgres=healthy\nredis=healthy\nstorage=healthy"
UP = "up -d --no-deps --no-build --pull never --wait "
MIGRATE = "run --rm --no-deps --pull never migrate"
FINGERPRINT = "a" * 64
INDEX = json.dumps({"schemaVersion": 2, "manifests": [
    {"platform": {"os": "linux", "architecture": arch}}
    for arch in ("amd64", "arm64", "arm64")
]})
SINGLE = json.dumps({"schemaVersion": 2, "config": {"digest": "sha256:" + "d" * 64},
                     "layers": [{"digest": "sha256:" + "b" * 64}]})

MOCK = r'''
python3() { "$PYTHON_EXE" "$@"; }
cosign() {
  printf 'cosign %s\n' "$*" >> "$CALLS"
  [[ "$1" == verify && "$SIGNED" == yes ]]
}
docker() {
  if [[ "$1" == compose ]]; then
    [[ "$*" == "compose --env-file .env.production -f compose.prod.yaml --profile office-import --profile video "* ]] || return 96
    shift 9
  fi
  printf '%s\n' "$*" >> "$CALLS"
  if [[ -n "$FAIL_AT" && "$*" == *"$FAIL_AT"* ]]; then return 42; fi
  case "$*" in
    "config --environment") printf '%s\n' "$DEPLOY_ENV" 'PASSWORD=private-credential' ;;
    "ps --status running --format {{.Service}}={{.Health}}") printf '%s\n' "$RUNNING" ;;
    "image inspect --format "*)
      echo 'DUMMY=private-credential'
      case "${!#}" in
        *:export-latest) echo "NEXT_DEPLOYMENT_ID=$EXPORT_ID" ;;
        *) echo "NEXT_DEPLOYMENT_ID=$APP_ID" ;;
      esac ;;
    "buildx imagetools inspect --raw "*) printf '%s' "$MANIFEST" ;;
    "buildx imagetools create "*|"pull "*|"run "*|"up "*|"ps") return 0 ;;
    *) echo "Unexpected command" >&2; return 97 ;;
  esac
}
'''


@unittest.skipUnless(BASH and Path(BASH).exists(), "Bash is required")
class ReleaseTests(unittest.TestCase):
    def invoke(self, script="deploy-update", *args, **options):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            mock, calls, output = (path / name for name in ("mock.sh", "calls", "output"))
            mock.write_text(MOCK, encoding="utf-8", newline="\n")
            calls.touch()
            output.touch()
            env = dict(os.environ, BASH_ENV=mock.as_posix(), CALLS=calls.as_posix(),
                       PYTHON_EXE=Path(sys.executable).as_posix(), IMAGE=IMAGE, SIGNED="yes",
                       GITHUB_OUTPUT=output.as_posix(), GITHUB_STEP_SUMMARY=(path / "summary").as_posix(),
                       GITHUB_SHA="abc", GITHUB_REF="refs/heads/main", GITHUB_EVENT_NAME="push",
                       GITHUB_WORKFLOW_REF="org/app/.github/workflows/docker-build.yml@refs/heads/main",
                       DEPLOY_ENV=WEB, RUNNING=HEALTHY, FAIL_AT="", MANIFEST=INDEX,
                       APP_ID="build-1", EXPORT_ID="build-1")
            env.update(options)
            # Refuse to run if BASH_ENV was ignored, even on a host with Docker installed.
            result = subprocess.run([BASH, "-c", 'declare -F docker cosign >/dev/null || exit 99; source "$0" "$@"',
                                     f"scripts/{script}.sh", *args],
                                    cwd=ROOT, env=env, capture_output=True, text=True, timeout=20)
            self.assertNotIn("private-credential", result.stdout + result.stderr)
            self.assertNotIn(KEY.split("=")[1], result.stdout + result.stderr)
            self.assertNotIn(result.returncode, (96, 97, 99), result.stderr)
            return result, calls.read_text().splitlines(), dict(
                line.split("=", 1) for line in output.read_text().splitlines())

    def test_only_shared_app_and_migrations_by_default(self):
        result, calls, _ = self.invoke()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual([c for c in calls if c.startswith("pull ")], ["pull web"])
        self.assertEqual(calls[-4:], [MIGRATE, UP + "worker creation-worker creation-language", UP + "web", "ps"])
        self.assertNotIn("--force-recreate", " ".join(calls))
        self.assertIn("total ", result.stdout)

    def test_colocated_export_renderer_and_tools_pulled_before_migration(self):
        result, calls, _ = self.invoke("deploy-update", "--tools",
                                       DEPLOY_ENV="\n".join((WEB, EXPORT, RENDER, KEY)))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual([c for c in calls if c.startswith("pull ")], [
            "pull web", "pull creation-export", "pull animation-render", "pull tools"])
        self.assertIn(UP + "worker creation-worker creation-language creation-export animation-render tools", calls)
        self.assertLess(calls.index("pull tools"), calls.index(MIGRATE))

    def test_local_uses_no_network_and_keeps_import_only_worker(self):
        result, calls, _ = self.invoke("deploy-update", "--local", "--tools",
                                       RUNNING=HEALTHY + "\ncreation-export=",
                                       DEPLOY_ENV=WEB + "\n" + RENDER + "\nANIMATION_RENDER_URL=https://remote")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse(any(c.startswith("pull ") or "animation-render" in c for c in calls))
        self.assertIn(UP + "worker creation-worker creation-language creation-export tools", calls)

    def test_errors_before_migration_leave_services_untouched(self):
        for options in ({"RUNNING": HEALTHY.replace("redis=healthy", "redis=starting")},
                        {"DEPLOY_ENV": RENDER + "\nANIMATION_RENDER_KEY=short"},
                        {"APP_ID": "", "EXPORT_ID": "", "DEPLOY_ENV": WEB + "\n" + EXPORT},
                        {"EXPORT_ID": "build-2", "DEPLOY_ENV": WEB + "\n" + EXPORT},
                        {"FAIL_AT": "pull creation-export", "DEPLOY_ENV": WEB + "\n" + EXPORT},
                        {"FAIL_AT": "config --environment"}):
            with self.subTest(options=options):
                result, calls, _ = self.invoke(**options)
                self.assertNotEqual(result.returncode, 0)
                self.assertFalse(any(c.startswith(("up ", "run ")) for c in calls))

    def test_missing_local_image_cannot_trigger_migrations(self):
        result, calls, _ = self.invoke("deploy-update", "--local", DEPLOY_ENV=WEB + "\n" + RENDER + "\n" + KEY,
                                       FAIL_AT=":animation-render-latest")
        self.assertEqual(result.returncode, 42, result.stderr)
        self.assertNotIn(MIGRATE, calls)

    def test_failed_migration_or_worker_update_does_not_replace_web(self):
        for failure in (MIGRATE, UP + "worker"):
            with self.subTest(failure=failure):
                result, calls, _ = self.invoke(FAIL_AT=failure)
                self.assertEqual(result.returncode, 42, result.stderr)
                self.assertNotIn(UP + "web", calls)
                self.assertTrue(calls[-1].startswith(failure))

    def test_signed_tools_index_reuses_verified_digest(self):
        result, calls, outputs = self.invoke("resolve-image-reuse", "tools", FINGERPRINT)
        self.assertEqual(result.returncode, 0, result.stderr)
        digest = "sha256:" + hashlib.sha256(INDEX.encode()).hexdigest()
        self.assertEqual(outputs["digest"], digest)
        self.assertTrue(outputs["cache_tag"].endswith(FINGERPRINT))
        self.assertIn("--certificate-identity=https://github.com/org/app/", calls[-1])
        self.assertTrue(calls[-1].endswith(IMAGE + "@" + digest))
        tags = [IMAGE + ":tools-" + suffix for suffix in ("latest", "main", "sha-abc")]
        result, calls, _ = self.invoke("retag-image", "tools", digest, TAGS="\n".join(tags))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(len(calls), 1)
        self.assertIn("--prefer-index=false", calls[0])
        for tag in tags:
            self.assertIn("--tag " + tag, calls[0])

    def test_cache_miss_unsigned_or_non_index_forces_rebuild(self):
        for options in ({"SIGNED": "no"}, {"FAIL_AT": "inspect --raw"}, {"MANIFEST": SINGLE},
                        {"MANIFEST": INDEX.replace("arm64", "amd64")}):
            with self.subTest(options=options):
                result, _, outputs = self.invoke("resolve-image-reuse", "tools", FINGERPRINT, **options)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn("cache_tag", outputs)
                self.assertNotIn("digest", outputs)

    def test_manual_or_versioned_release_always_runs_build(self):
        for options in ({"GITHUB_EVENT_NAME": "workflow_dispatch"}, {"GITHUB_REF": "refs/tags/v1"}):
            result, calls, outputs = self.invoke("resolve-image-reuse", "speech-review", FINGERPRINT, **options)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(calls, [])
            self.assertNotIn("digest", outputs)

    def test_single_arch_retag_keeps_sha_and_only_advances_latest_on_main(self):
        digest = "sha256:" + hashlib.sha256(SINGLE.encode()).hexdigest()
        for role in ("animation-render", "speech-review"):
            result, _, outputs = self.invoke("resolve-image-reuse", role, FINGERPRINT, MANIFEST=SINGLE)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(outputs["digest"], digest)
        for role, ref in (("export", "refs/tags/v1"), ("animation-render", "refs/heads/main")):
            result, calls, _ = self.invoke("retag-image", role, digest, GITHUB_REF=ref)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn(f"--tag {IMAGE}:{role}-sha-abc", calls[0])
            self.assertEqual("-latest" in calls[0], ref == "refs/heads/main")
            self.assertTrue(calls[0].endswith(IMAGE + "@" + digest))

    def test_malformed_digest_or_wrong_repository_cannot_be_published(self):
        for digest in ("latest", "sha256:" + FINGERPRINT):
            result, calls, _ = self.invoke("retag-image", "tools", digest, TAGS="other/repo:tools-latest")
            self.assertEqual(result.returncode, 2)
            self.assertEqual(calls, [])


if __name__ == "__main__":
    unittest.main()
