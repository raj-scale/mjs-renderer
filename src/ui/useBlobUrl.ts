import { useEffect, useState } from "react";

/** An object URL for a blob made asynchronously, revoked when it is replaced or the component goes away. */
export function useBlobUrl(make: () => Promise<Blob> | null, deps: unknown[]): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let dead = false;
    let made: string | null = null;
    setUrl(null);
    void make()?.then((b) => {
      if (dead) return;
      made = URL.createObjectURL(b);
      setUrl(made);
    }, () => undefined);
    return () => {
      dead = true;
      if (made) URL.revokeObjectURL(made);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return url;
}
