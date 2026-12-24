import type { Draft, DraftService, DraftSnapshot } from "./contracts";
import type { MarginAnnotation } from "./types";

type Writer = (id: number, value: string, expected: string) => Promise<void>;
type Listener = (state: DraftSnapshot) => void;

export class CommentConflict extends Error {
  constructor(readonly external: string) {
    super("批注已在其他位置修改，请选择保留的版本");
  }
}

export function validImageKey(key: string): boolean {
  return /^[A-Z2-9]{8}$/.test(key);
}

class SharedDraft {
  private text: string;
  private saved: string;
  private revision = 0;
  private error?: string;
  private external?: string;
  private readOnly: boolean;
  private listeners = new Set<Listener>();
  private timer?: ReturnType<typeof setTimeout>;
  private pending?: Promise<boolean>;
  private observed?: { value: string; readOnly: boolean };
  private refs = 0;

  constructor(
    private id: number,
    annotation: MarginAnnotation,
    private write: Writer,
    private collect: () => void,
  ) {
    this.text = this.saved = annotation.comment;
    this.readOnly = annotation.readOnly;
  }

  private snapshot(): DraftSnapshot {
    const status = this.external !== undefined ? "conflict"
      : this.readOnly ? "readonly" : this.error ? "error"
      : this.pending ? "saving" : this.text === this.saved ? "clean" : "dirty";
    return { text: this.text, saved: this.saved, revision: this.revision,
      status, message: this.error, external: this.external };
  }

  private notify(): void {
    const state = this.snapshot();
    for (const listener of this.listeners) {
      try { listener(state); } catch (error) { console.error(error); }
    }
    if (!this.refs && !this.pending && this.saved === this.text && this.external === undefined) {
      this.collect();
    }
  }

  refresh(value: string, readOnly: boolean): void {
    // Zotero also notifies about the item being saved by this instance.
    if (this.pending) {
      this.observed = { value, readOnly };
      return;
    }
    if (this.readOnly === readOnly && value === (this.external ?? this.saved)) return;
    this.readOnly = readOnly;
    if (this.text === this.saved || value === this.text) {
      this.text = this.saved = value;
      this.error = this.external = undefined;
      this.revision++;
    } else if (value !== this.saved) {
      this.external = value;
      this.error = new CommentConflict(value).message;
    } else {
      this.external = this.error = undefined;
    }
    this.schedule();
    this.notify();
  }

  private schedule(): void {
    clearTimeout(this.timer);
    if (this.readOnly || this.pending || this.external !== undefined || this.text === this.saved) return;
    this.timer = setTimeout(() => void this.flush(), 700);
  }

  private edit(text: string, revision: number): boolean {
    if (this.readOnly || this.revision !== revision) return false;
    if (text === this.text) return true;
    this.text = text;
    this.revision++;
    if (this.external === undefined) this.error = undefined;
    this.schedule();
    this.notify();
    return true;
  }

  flush(): Promise<boolean> {
    clearTimeout(this.timer);
    if (this.pending) return this.pending;
    if (this.external !== undefined) return Promise.resolve(false);
    if (this.saved === this.text) return Promise.resolve(true);
    if (this.readOnly) return Promise.resolve(false);
    this.error = undefined;
    // Set pending before calling the writer, even when a mock resolves synchronously.
    this.pending = Promise.resolve().then(async () => {
      try {
        while (this.saved !== this.text) {
          const next = this.text;
          await this.write(this.id, next, this.saved);
          this.saved = next;
          if (this.observed) {
            this.readOnly = this.observed.readOnly;
            if (this.observed.value !== next) throw new CommentConflict(this.observed.value);
            this.observed = undefined;
            if (this.readOnly && this.saved !== this.text) return false;
          }
        }
        return true;
      } catch (error) {
        if (error instanceof CommentConflict) this.external = error.external;
        this.error = error instanceof Error ? error.message : "保存失败";
        return false;
      } finally {
        this.observed = undefined;
        this.pending = undefined;
        this.notify();
      }
    });
    this.notify();
    return this.pending;
  }

  acquire(): Draft {
    this.refs++;
    let released = false;
    const subscriptions = new Set<Listener>();
    return {
      snapshot: () => this.snapshot(),
      subscribe: listener => {
        if (released) return () => {};
        const wrapped: Listener = state => listener(state);
        subscriptions.add(wrapped);
        this.listeners.add(wrapped);
        wrapped(this.snapshot());
        return () => { subscriptions.delete(wrapped); this.listeners.delete(wrapped); };
      },
      edit: (text, revision) => !released && this.edit(text, revision),
      toggleTask: ({ offset, checked }, revision) => {
        const token = this.text.slice(offset - 1, offset + 2);
        if (released || !/^\[[ xX]\]$/.test(token) || checked !== (token[1] !== " ")) return false;
        return this.edit(this.text.slice(0, offset) + (checked ? " " : "x")
          + this.text.slice(offset + 1), revision);
      },
      insertImage: (key, from, to, revision) => {
        if (released || !validImageKey(key) || !Number.isInteger(from) || !Number.isInteger(to)
          || from < 0 || from > to || to > this.text.length) return false;
        return this.edit(this.text.slice(0, from) + "![image](zmm-att://" + key + ")"
          + this.text.slice(to), revision);
      },
      flush: () => released ? Promise.resolve(false) : this.flush(),
      cancel: () => {
        if (released || this.pending || this.external !== undefined || this.readOnly) return false;
        clearTimeout(this.timer);
        this.text = this.saved;
        this.revision++;
        this.error = undefined;
        this.notify();
        return true;
      },
      resolveConflict: choice => {
        if (released || this.external === undefined || this.pending) return false;
        this.saved = this.external;
        if (choice === "external") this.text = this.saved;
        this.external = this.error = undefined;
        this.revision++;
        this.schedule();
        this.notify();
        return true;
      },
      release: () => {
        if (released) return;
        released = true;
        for (const listener of subscriptions) this.listeners.delete(listener);
        subscriptions.clear();
        if (--this.refs === 0) {
          if (!this.error) void this.flush();
          this.notify();
        }
      },
    };
  }
}

export class DraftManager implements DraftService {
  private active = new Map<number, SharedDraft>();
  constructor(private write: Writer) {}

  open(annotation: MarginAnnotation): Draft {
    const id = annotation.itemID;
    let draft = this.active.get(id);
    if (!draft) {
      draft = new SharedDraft(id, annotation, this.write, () => this.active.delete(id));
      this.active.set(id, draft);
    }
    return draft.acquire();
  }

  has(id: number): boolean {
    return this.active.has(id);
  }

  refresh(id: number, text: string, readOnly: boolean): void {
    this.active.get(id)?.refresh(text, readOnly);
  }

  async flushAll(): Promise<boolean> {
    const results = await Promise.all(Array.from(this.active.values(), draft => draft.flush()));
    return results.every(Boolean);
  }
}
