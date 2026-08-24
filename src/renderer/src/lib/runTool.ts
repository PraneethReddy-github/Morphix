import type { JobOptions, OperationType } from '@shared/types'
import { uid } from './ids'
import { useStore } from '../store/useStore'

export async function runTool(
  operation: OperationType,
  inputs: string[],
  targetFormat: string,
  options: JobOptions,
  label?: string
): Promise<string> {
  const id = uid('job')
  useStore.getState().setShowQueue(true)
  await window.morphix.enqueue([{ id, operation, inputs, targetFormat, options, label }])
  useStore.getState().pushToast({ kind: 'info', title: 'Added to queue', message: label })
  return id
}
