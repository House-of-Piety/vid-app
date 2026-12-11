import { Icon } from './Icons';
import { VRSettings } from '../vr/ui/VRSettings';

export function VRSettingsScreen({ onClose }: { onClose: () => void }) {
  return (
    <div className="page">
      <header className="page-top">
        <button className="icon-btn" onClick={onClose} aria-label="Volver">
          <Icon name="back" />
        </button>
        <h1>Ajustes del visor VR</h1>
      </header>
      <VRSettings />
    </div>
  );
}
