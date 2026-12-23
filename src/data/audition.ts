/** La app nativa todavía no incluye música. */
export async function audition(
  _id: string,
  _source: { track?: string; ref?: string; start: number },
  _onChange: (playing: string | null) => void,
): Promise<void> {}

export function stopAudition(): void {}
