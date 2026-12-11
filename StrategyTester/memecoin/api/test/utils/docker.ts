import { spawnSync } from 'node:child_process';

/**
 * Jest cannot skip a test from inside it: the Docker-dependent suites pick `describe` or `describe.skip`
 * from this answer, so a missing Docker shows up as "skipped" and not as a silent pass.
 * `docker info` honours DOCKER_HOST like testcontainers does.
 */
export function isDockerAvailable(): boolean {
  const result = spawnSync('docker', ['info'], { stdio: 'ignore', timeout: 10_000 });
  return result.status === 0;
}
