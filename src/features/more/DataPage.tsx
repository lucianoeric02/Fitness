import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, Trash2, Upload } from 'lucide-react';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { AppHeader } from '@/components/layout/AppHeader';
import { PageContainer } from '@/components/layout/PageContainer';
import { useToast } from '@/components/ui/Toast';
import {
  BackupError,
  backupFileName,
  backupStats,
  exportBackup,
  parseBackup,
  restoreBackup,
  wipeAllData,
  type BackupFile,
} from '@/data/backup';
import { db, TABLE_NAMES } from '@/data/db';
import { saveTextFile } from '@/services/fileExport';
import { removeSeedExercises } from '@/data/repos/exercises';
import { removeSeedFoods } from '@/data/repos/foods';
import { checkIntegrity, repairIntegrity, type IntegrityIssue } from '@/data/integrity';
import { formatNumber } from '@/lib/numbers';

export function DataPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);
  const [pending, setPending] = useState<BackupFile | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [confirmSeed, setConfirmSeed] = useState(false);
  const seedCount = useLiveQuery(async () => (await db.exercises.toArray()).filter((e) => e.isSeed && !e.archivedAt).length, []);
  const seedFoodCount = useLiveQuery(async () => (await db.foods.toArray()).filter((f) => f.isSeed && !f.archivedAt).length, []);
  const [confirmSeedFoods, setConfirmSeedFoods] = useState(false);
  const [issues, setIssues] = useState<IntegrityIssue[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [confirmRepair, setConfirmRepair] = useState(false);

  const totalRecords = useLiveQuery(async () => {
    const counts = await Promise.all(TABLE_NAMES.map((t) => db.table(t).count()));
    return counts.reduce((a, b) => a + b, 0);
  }, []);

  const onExport = async () => {
    setExporting(true);
    try {
      const backup = await exportBackup();
      const result = await saveTextFile(backupFileName(), JSON.stringify(backup));
      if (result === 'cancelled') toast.info('Exportação cancelada.');
      else toast.success(`Backup gerado com ${formatNumber(backupStats(backup).totalRecords)} registros.`);
    } catch (e) {
      console.error(e);
      toast.error('Não foi possível gerar o backup.');
    } finally {
      setExporting(false);
    }
  };

  const onPickFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPending(parseBackup(await file.text()));
    } catch (e) {
      toast.error(e instanceof BackupError ? e.message : 'Não foi possível ler o arquivo.');
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const pendingStats = pending ? backupStats(pending) : null;

  return (
    <>
      <AppHeader title="Dados e backup" back="/mais" />
      <PageContainer className="gap-4">
        <Card>
          <SectionHeader title="Neste aparelho" />
          <p className="text-body">
            <b className="tabular">{totalRecords === undefined ? '…' : formatNumber(totalRecords)}</b>{' '}
            <span className="text-muted">registros salvos localmente</span>
          </p>
          <p className="mt-2 text-caption text-muted">
            Desinstalar o app ou limpar os dados dele no Android apaga tudo. Exporte um backup com frequência e guarde no Google Drive.
          </p>
        </Card>

        <Card className="flex flex-col gap-3">
          <SectionHeader title="Backup" />
          <Button variant="primary" block loading={exporting} icon={<Download className="size-5" />} onClick={onExport}>
            Exportar backup
          </Button>
          <Button variant="secondary" block icon={<Upload className="size-5" />} onClick={() => fileInput.current?.click()}>
            Importar backup
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => void onPickFile(e.target.files?.[0])}
          />
        </Card>

        {(seedCount ?? 0) > 0 && (
          <Card className="flex flex-col gap-3">
            <SectionHeader title="Dados de exemplo" />
            <p className="text-caption text-muted">
              {seedCount} exercícios do catálogo inicial. Removê-los não afeta exercícios que você criou. Os que estão em rotinas ou no histórico são apenas arquivados.
            </p>
            <Button variant="secondary" block onClick={() => setConfirmSeed(true)}>
              Remover catálogo inicial
            </Button>
          </Card>
        )}
        {(seedFoodCount ?? 0) > 0 && (
          <Card className="flex flex-col gap-3">
            <p className="text-caption text-muted">{seedFoodCount} alimentos do catálogo inicial. Registros já feitos não mudam ao remover.</p>
            <Button variant="secondary" block onClick={() => setConfirmSeedFoods(true)}>
              Remover alimentos de exemplo
            </Button>
          </Card>
        )}

        <Card className="flex flex-col gap-3">
          <SectionHeader title="Integridade dos dados" />
          <p className="text-caption text-muted">Procura registros órfãos, duplicados ou inconsistentes. A verificação só lê; correções só acontecem se você confirmar.</p>
          <Button
            variant="secondary"
            block
            loading={checking}
            onClick={async () => {
              setChecking(true);
              try {
                setIssues(await checkIntegrity());
              } catch (e) {
                console.error(e);
                toast.error('Não foi possível verificar os dados.');
              } finally {
                setChecking(false);
              }
            }}
          >
            Verificar integridade
          </Button>
          {issues && issues.length === 0 && <p className="text-caption text-accent">Nenhum problema encontrado.</p>}
          {issues && issues.length > 0 && (
            <>
              <ul className="flex flex-col gap-1.5 text-caption">
                {issues.map((i) => (
                  <li key={i.key} className="flex justify-between gap-3">
                    <span className="text-muted">{i.label}</span>
                    <b className="tabular text-ink">{i.count}</b>
                  </li>
                ))}
              </ul>
              {issues.some((i) => i.fix) && (
                <Button block onClick={() => setConfirmRepair(true)}>
                  Corrigir problemas
                </Button>
              )}
              {issues.some((i) => !i.fix) && <p className="text-xs text-faint">Itens sem correção automática precisam de revisão manual (editar ou excluir o registro).</p>}
            </>
          )}
        </Card>

        <Card className="flex flex-col gap-3 border-danger/20">
          <SectionHeader title="Zona de risco" />
          <Button variant="danger" block icon={<Trash2 className="size-5" />} onClick={() => setConfirmWipe(true)}>
            Apagar todos os dados
          </Button>
        </Card>
      </PageContainer>

      <ConfirmSheet
        open={pending !== null}
        onClose={() => setPending(null)}
        title="Restaurar backup?"
        confirmLabel="Substituir dados"
        description={
          pending && pendingStats ? (
            <>
              <p>
                O backup de{' '}
                <b className="text-ink">{new Date(pending.exportedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</b>{' '}
                contém <b className="text-ink">{formatNumber(pendingStats.totalRecords)} registros</b>.
              </p>
              <p className="mt-2">Todos os dados atuais deste aparelho serão substituídos. Isso não pode ser desfeito.</p>
              <Button variant="secondary" size="sm" className="mt-3" icon={<Download className="size-4" />} onClick={() => void onExport()}>
                Exportar dados atuais antes
              </Button>
            </>
          ) : null
        }
        onConfirm={async () => {
          if (!pending) return;
          try {
            const stats = await restoreBackup(pending);
            setPending(null);
            toast.success(`Backup restaurado: ${formatNumber(stats.totalRecords)} registros.`);
            navigate('/', { replace: true });
          } catch (e) {
            console.error(e);
            toast.error('Falha ao restaurar. Seus dados atuais foram mantidos.');
          }
        }}
      />

      <ConfirmSheet
        open={confirmSeed}
        onClose={() => setConfirmSeed(false)}
        title="Remover catálogo inicial?"
        confirmLabel="Remover"
        description="Os exercícios de exemplo saem da biblioteca. Treinos e rotinas que usam algum deles continuam intactos (esses ficam arquivados). O catálogo não é reinstalado automaticamente."
        onConfirm={async () => {
          const r = await removeSeedExercises();
          setConfirmSeed(false);
          toast.success(`${r.deleted} removidos${r.archived ? `, ${r.archived} arquivados (em uso)` : ''}.`);
        }}
      />
      <ConfirmSheet
        open={confirmRepair}
        onClose={() => setConfirmRepair(false)}
        destructive={false}
        title="Corrigir dados?"
        confirmLabel="Corrigir"
        description={
          <>
            <ul className="list-disc pl-5">
              {(issues ?? [])
                .filter((i) => i.fix)
                .map((i) => (
                  <li key={i.key}>
                    {i.label}: {i.fix}.
                  </li>
                ))}
            </ul>
            <p className="mt-2">Recomendado: exporte um backup antes.</p>
          </>
        }
        onConfirm={async () => {
          try {
            const n = await repairIntegrity();
            setConfirmRepair(false);
            setIssues(await checkIntegrity());
            toast.success(`${n} registro${n === 1 ? '' : 's'} corrigido${n === 1 ? '' : 's'}.`);
          } catch (e) {
            console.error(e);
            toast.error('A correção falhou; nenhum dado foi alterado.');
          }
        }}
      />
      <ConfirmSheet
        open={confirmSeedFoods}
        onClose={() => setConfirmSeedFoods(false)}
        title="Remover alimentos de exemplo?"
        confirmLabel="Remover"
        description="Os alimentos do catálogo inicial saem da busca. Registros feitos continuam com os valores originais; os usados em modelos ficam arquivados."
        onConfirm={async () => {
          const r = await removeSeedFoods();
          setConfirmSeedFoods(false);
          toast.success(`${r.deleted} removidos${r.archived ? `, ${r.archived} arquivados (em modelos)` : ''}.`);
        }}
      />
      <ConfirmSheet
        open={confirmWipe}
        onClose={() => setConfirmWipe(false)}
        title="Apagar todos os dados?"
        confirmLabel="Apagar tudo"
        description={
          <>
            <p>Perfil, metas, pesagens, treinos e refeições serão removidos deste aparelho.</p>
            <p className="mt-2 text-ink">Se ainda não exportou um backup, cancele e faça isso primeiro.</p>
          </>
        }
        onConfirm={async () => {
          try {
            await wipeAllData();
            setConfirmWipe(false);
            toast.success('Dados apagados.');
            navigate('/boas-vindas', { replace: true });
          } catch (e) {
            console.error(e);
            toast.error('Não foi possível apagar os dados.');
          }
        }}
      />
    </>
  );
}
