// src/components/ui/globalswitch.tsx
import React from 'react';

interface GlobalSwitchProps {
  checked: boolean;
  onToggle: () => void;
  label: string;
}

const GlobalSwitch: React.FC<GlobalSwitchProps> = ({ checked, onToggle, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    className={`global-switch ${checked ? 'global-switch--on' : ''}`}
    onClick={onToggle}
  >
    <span className="global-switch-knob" />
  </button>
);

export default GlobalSwitch;
