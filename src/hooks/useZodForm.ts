import { zodResolver } from '@hookform/resolvers/zod'
import {
  useForm,
  type FieldValues,
  type Resolver,
  type UseFormProps,
} from 'react-hook-form'
import { type ZodType } from 'zod'

export function useZodForm<TFieldValues extends FieldValues>(
  schema: ZodType<TFieldValues, TFieldValues>,
  options?: UseFormProps<TFieldValues>,
) {
  const resolver: Resolver<TFieldValues> = zodResolver(schema)

  return useForm<TFieldValues>({
    ...options,
    resolver,
  })
}
