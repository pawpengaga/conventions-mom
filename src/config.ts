// ** TYPES *************************************

/**
 * Niveles de serveridad de cara a VSCode
 */
export type Severity = 'error' | 'warning'

/**
 * Estilos de casing admitidos comunes en OOP
 */
export type CaseStyle = 'PascalCase' | 'camelCase' | 'snake_case' | 'SCREAMING_SNAKE_CASE' | 'kebab-case'

export interface ClassRule {
  /** Regex para reglar las keywords del lenguaje de programación */
  declarationPattern: string
  /** Regex para reglar los nombres dados por el usuario */
  namePattern: string
  /** Mensaje mostarado en el diagnóstico del linter */
  message: string
  /** Nivel de severidad de la ocurrencia. Por defecto: `"error"` */
  severity?: Severity
  /** Estilo de casing esperado */
  expectedCase?: CaseStyle
  /** Sufijo requerido para satisfacer la regla: Ej: `Controller` */
  requiredSuffix?: string
  /** Prefijo requerido para satisfacer la regla: Ej: `Abstract` */
  requiredPrefix?: string
}

export interface FileRule {
  /** Patrón glob para el que la regla aplica. Ej: `double-star slash ts` */
  glob: string
  /** El estilo de casing para el archivo sin extensión */
  expectedCase: CaseStyle
  /** Si el nombre de archivo debe matchear con la clase dentro de este */
  mustMatchClassName?: boolean
  /**
   * Raíz de autoload de Zeitwerk (relativa al workspace). Cuando se especifica,
   * el analizador deduce la ruta constante esperada a partir de la ruta del
   * archivo relativa a esta raíz y verifica que el archivo declare una
   * estructura equivalente.
   * 
   * Ejemplo:
   * ```ts
   * zeitwerkRoot: "app"` + archivo `"app/models/billing/invoice.rb"
   * ```
   * 
   * -> se espera `Billing::Invoice`
   * (módulo `Billing` + clase `Invoice`, o `class Billing::Invoice`,
   * o `module Billing::Invoice`, etc.)
   */
  zeitwerkRoot?: string
  /** Nivel de severidad de la ocurrencia. Por defecto: `"error"` */
  severity?: Severity
}

export interface LanguageProfile {
  /** Nombres de lenguaje según la convención de vscode */
  languageIds: string[]
  /** Reglas de naming para Clase/Tipo */
  classRules: ClassRule[]
  /** Reglas para los nombres de archivos */
  fileRules?: FileRule[]
}

export interface NamingConfig {
  version: number
  /** Un perfil por familia de lenguajes de programación */
  profiles: LanguageProfile[]
}

// ** LOADER *************************************

/**
 * Método para cargar el archivo de configuración
 * @param raw El archivo en cuestión
 */
export function loadConfig(raw: unknown): NamingConfig {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('.momknowsbest.json debe ser un objeto JSON')
  }

  // Las validaciones son mínimas, se confía en el input del usuario
  const obj = raw as Record<string, unknown>
  if (!Array.isArray(obj.profiles)) {
    throw new Error('.momknowsbest.json debe tener un array de "profiles"')
  }

  return raw as NamingConfig

}