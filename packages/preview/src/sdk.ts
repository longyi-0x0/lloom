export interface PreviewLocator {
  readonly query: "role" | "label" | "text" | "testId" | "css";
  readonly value: string;
  readonly options?: { name?: string; exact?: boolean };
}

export interface PreviewOperations {
  canvas: {
    getByRole(role: string, options?: { name?: string; exact?: boolean }): PreviewLocator;
    getByLabel(value: string): PreviewLocator;
    getByText(value: string): PreviewLocator;
    getByTestId(value: string): PreviewLocator;
    locator(selector: string): PreviewLocator;
  };
  user: {
    click(target: PreviewLocator): Promise<void>;
    hover(target: PreviewLocator): Promise<void>;
    pointerDown(target: PreviewLocator): Promise<void>;
    pointerUp(): Promise<void>;
    fill(target: PreviewLocator, value: string): Promise<void>;
    press(target: PreviewLocator, key: string): Promise<void>;
  };
  events: { count(name: string): number };
  expect(value: unknown): {
    toBe(expected: unknown): void;
    toBeDisabled(): Promise<void>;
    toBeVisible(): Promise<void>;
    toBeFocused(): Promise<void>;
    toHaveValue(expected: string): Promise<void>;
    toHaveCount(expected: number): Promise<void>;
  };
  checkConstraint(id: string, verify: () => void | Promise<void>): Promise<void>;
}

export type PreviewStep = (context: PreviewOperations) => void | Promise<void>;

export type Args = Record<string, unknown>;

export interface PreviewInput<A, Node> {
  props: Readonly<Record<string, string | number>>;
  slots: Readonly<Record<string, Node>>;
  args: A;
  state: string | null;
  emit(name: string, payload?: unknown): void;
}

export type PreviewRender<A, Node> = (context: PreviewInput<A, Node>) => Node;

export interface PreviewOptions<A, Node> {
  design: string;
  args?: Partial<A>;
  states?: Record<string, {
    args?: Partial<A>;
    render?: PreviewRender<A, Node>;
    play?: PreviewStep;
    verify?: PreviewStep;
  }>;
  play?: PreviewStep;
  verify?: PreviewStep;
}
