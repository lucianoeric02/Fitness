import { AlertTriangle } from 'lucide-react';

/** Shown when the local database cannot be opened. Nothing is deleted. */
export function StorageErrorScreen({ error }: { error: unknown }) {
  const name = error instanceof Error ? error.name : 'Erro';
  const hint =
    name === 'VersionError'
      ? 'Os dados foram criados por uma versão mais nova do Iron Track. Instale a versão mais recente do APK; seus dados continuam guardados.'
      : name === 'QuotaExceededError'
        ? 'O armazenamento do aparelho está cheio. Libere espaço e tente novamente.'
        : name === 'UpgradeError' || name === 'DatabaseClosedError'
          ? 'A atualização do banco de dados não foi concluída. Nenhum dado foi apagado: a atualização é desfeita automaticamente. Tente abrir de novo.'
          : 'O armazenamento local não respondeu. Feche e abra o app novamente.';
  return (
    <div className="mx-auto flex min-h-dvh max-w-app flex-col items-center justify-center px-6 text-center pt-safe pb-safe">
      <div className="mb-4 flex size-14 items-center justify-center rounded-2xl border border-danger/30 bg-danger/10 text-danger">
        <AlertTriangle className="size-6" />
      </div>
      <h1 className="text-xl font-semibold">Não foi possível abrir seus dados</h1>
      <p className="mt-2 text-body text-muted">{hint}</p>
      <p className="mt-2 text-xs text-faint">Código: {name}</p>
      <button type="button" onClick={() => window.location.reload()} className="pressable mt-6 h-12 rounded-control bg-accent px-6 font-semibold text-accent-ink">
        Tentar novamente
      </button>
    </div>
  );
}
