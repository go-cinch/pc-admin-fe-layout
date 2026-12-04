export type RegistrationCandidate = Readonly<{
  username: string;
  password: string;
}>;

export class RegistrationChallenge {
  private currentRevision = 0;
  private candidate?: RegistrationCandidate;
  private lookup?: { username: string; result: Promise<boolean> };
  private readonly checkAvailability: (username: string) => Promise<boolean>;

  constructor(checkAvailability: (username: string) => Promise<boolean>) {
    this.checkAvailability = checkAvailability;
  }

  get revision() {
    return this.currentRevision;
  }

  reset() {
    this.currentRevision++;
    this.candidate = undefined;
  }

  clearAvailability() {
    this.lookup = undefined;
  }

  available(username: string): Promise<boolean> {
    if (this.lookup?.username === username) return this.lookup.result;
    const result = this.checkAvailability(username).catch((error) => {
      if (this.lookup?.result === result) this.clearAvailability();
      throw error;
    });
    this.lookup = { username, result };
    return result;
  }

  async prepare(username: string, password: string) {
    const revision = this.currentRevision;
    const normalized = username.trim();
    const available = await this.available(normalized);
    if (revision !== this.currentRevision)
      return { status: "cancelled" } as const;
    if (!available) return { status: "duplicate" } as const;
    this.candidate = { username: normalized, password };
    return { status: "ready", candidate: this.candidate } as const;
  }

  consume(candidate: RegistrationCandidate) {
    if (this.candidate !== candidate) return false;
    this.candidate = undefined;
    return true;
  }
}
