export function redactConnectionUrl(connectionUrl: string): string {
  try {
    const url = new URL(connectionUrl);
    if (url.password) url.password = 'redacted';
    return url.toString();
  } catch {
    return '[configured]';
  }
}
