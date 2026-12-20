import React from 'react';
import { Glass } from 'glisse';

/**
 * PanelSurface
 * Wraps the main landing/auction hub surface in Glisse Liquid Glass
 * so the stadium aurora backdrop bends and frosts cleanly behind both columns.
 */
const PanelSurface = ({ children, className = '' }) => {
  return (
    <div className={`relative w-full max-w-6xl z-10 ${className}`}>
      <Glass
        variant="regular"
        style={{ borderRadius: 36, padding: 8 }}
        className="w-full"
      >
        {children}
      </Glass>
    </div>
  );
};

export default PanelSurface;
