import { Component, type ReactNode } from 'react';

type RenderBoundaryProps = {
  children: ReactNode;
  /** Shown when this section throws. Optional chrome passes quiet and disappears. */
  label?: string;
  quiet?: boolean;
  /** Changing this clears a previous error, for example after navigation. */
  resetKey?: string;
};

type RenderBoundaryState = {
  error: Error | null;
};

export class RenderBoundary extends Component<
  RenderBoundaryProps,
  RenderBoundaryState
> {
  state: RenderBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): RenderBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  componentDidUpdate(prev: RenderBoundaryProps) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    if (this.props.quiet) return null;
    return (
      <div role="alert" style={{ padding: '16px 12px', textAlign: 'center' }}>
        <p style={{ margin: 0, opacity: 0.75 }}>
          {this.props.label || 'This part couldn’t be shown.'}
        </p>
        <button
          type="button"
          style={{ marginTop: 8 }}
          onClick={() => this.setState({ error: null })}
        >
          Try again
        </button>
      </div>
    );
  }
}
