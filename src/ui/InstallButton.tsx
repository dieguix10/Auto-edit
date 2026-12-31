import { Button } from './Button';
import { useInstall } from './install';

export function InstallButton() {
  const install = useInstall();
  return install ? <Button label="Instalar programa" icon="download" kind="secondary" onPress={install} style={{ height: 40 }} /> : null;
}
