/** Leaves the app or reloads it at `address`, unlike a router navigation. Its own file so that tests can replace it. */
export function goTo(address: string): void {
  window.location.assign(address);
}
