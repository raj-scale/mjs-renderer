/** Turns Mermaid's terse errors into something a presenter can act on. */
export function friendlyError(source: string, err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (source.trim() === "") return "The diagram is empty. Type or paste a Mermaid flowchart, for example: flowchart TD";
  if (msg.startsWith("No diagram type detected")) {
    return "This isn't recognised as a Mermaid diagram. A flowchart starts with a line such as: flowchart TD";
  }
  return msg;
}
