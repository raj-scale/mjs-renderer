import { useEffect, useRef, useState } from "react";

/** Object URLs for a set of blobs (thumbnails), made once per name and size and revoked when they are no longer needed. */
export function useObjectUrls(blobs: Readonly<Record<string, Blob>> | undefined): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const latest = useRef(blobs);
  latest.current = blobs;
  const key = Object.entries(blobs ?? {}).map(([k, b]) => `${k}:${b.size}`).sort().join("|");
  useEffect(() => {
    const made = Object.fromEntries(Object.entries(latest.current ?? {}).map(([k, b]) => [k, URL.createObjectURL(b)]));
    setUrls(made);
    return () => Object.values(made).forEach((u) => URL.revokeObjectURL(u));
  }, [key]);
  return urls;
}
