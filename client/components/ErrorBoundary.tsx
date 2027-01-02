import { Component, type ComponentChildren } from "preact";
import { reportError } from "../lib/error-reporting";
import { Button } from "./ui/Button";
import { StateBlock } from "./ui/StateBlock";

type Props = {
  children: ComponentChildren;
  mapChunk?: boolean;
};

type State = {
  error: Error | null;
};

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  componentDidCatch(error: Error): void {
    this.setState({ error });
    reportError(error);
  }

  private reload = () => {
    window.location.reload();
  };

  private retryChunk = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      if (this.props.mapChunk) {
        return (
          <StateBlock
            message="Couldn't load the map."
            action={
              <Button variant="primary" onClick={this.retryChunk}>
                Retry
              </Button>
            }
          />
        );
      }
      return (
        <StateBlock
          message="Something broke."
          action={
            <Button variant="primary" onClick={this.reload}>
              Reload
            </Button>
          }
        />
      );
    }
    return this.props.children;
  }
}