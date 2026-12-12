import React from "react";

// Plain JavaScript class component, no TypeScript types.
export class LegacyInput extends React.Component {
  render() {
    const { label, value } = this.props;
    return (
      <label>
        {label}
        <input value={value} />
      </label>
    );
  }
}
