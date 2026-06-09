import { CaseStyle } from "./config"

/**
 * ### Tokenizador
 * 
 * Descompone cada nombre con casing de programación en sus palabras humanas
 * 
 * Maneja: PascalCase, camelCase, snake_case, SCREAMING_SNAKE, kebab-case, mezclados.
 * @param name Un String cualquiera
 * @returns Las palabras que conformaban el string, separadas
 */
export function tokenize(name: string): string[] {
  return name
    .replace(/[-_]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(' ')
    .map(t => t.trim())
    .filter(Boolean)
}

// ** Convertidores ------------------------------------
// Todos trabajan sobre strings

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()
const lower = (s: string) => s.toLowerCase()

/**
 * Convierte cualquier string al case especificado
 * @param name Un string regular
 * @param style Uno de los estilos disponibles
 */
export function toCase(name: string, style: CaseStyle): string {
  const tokens: string[] = tokenize(name)
  if (!tokens.length) return name

  switch (style) {
    case 'PascalCase':
      return tokens.map(capitalize).join('')
    case 'camelCase':
      return tokens[0].toLowerCase() + tokens.slice(1).map(capitalize).join('')
    case 'snake_case':
      return tokens.map(lower).join('_')
    case 'SCREAMING_SNAKE_CASE':
      return tokens.map(t => t.toUpperCase()).join('_')
    case 'kebab-case':
      return tokens.map(lower).join('-')
  }
  
}

/**
 * ### Builder de sugerencias
 * Da una sugerencia de un nombre correcto en base a un nombre inválido y la regla rota
 */
export function suggestName(
  badName: string,
  opts: {
    expectedCase?: CaseStyle
    requiredPrefix?: string
    requiredSuffix?: string
  }
): string {
  const { expectedCase, requiredPrefix, requiredSuffix } = opts


  // Recortar los prefijos y sufijos existentes para evitar duplicaciones durante la creación de la sugerencia
  let base = badName

  if (requiredPrefix && base.startsWith(requiredPrefix)) {
    base = base.slice(requiredPrefix.length)
  }
  if (requiredSuffix && base.endsWith(requiredSuffix)) {
    base = base.slice(0, -requiredSuffix.length)
  }

  // Conversión a case esperado para sugerencia
  if (expectedCase) {
    base = toCase(base, expectedCase)
  }

  // Re aplicar prefijo y sufijo
  const prefix = requiredPrefix ?? ''
  const suffix = requiredSuffix ?? ''

  // Tratamiento especial para nombres PascalCase
  if (prefix && expectedCase === 'PascalCase' && base.length > 0) {
    base = base.charAt(0).toUpperCase() + base.slice(1)
  }

  // Construcción final del nombre sugerido
  return `${prefix}${base}${suffix}`

}

// ** HELPERS PARA NOMBRES DE ARCHIVO ----------------------------------

/**
 * Devuelve el nombre de archivo sin extensión
 * @param filePath La ruta a un archivo dentro del proyecto
 */
export function fileStem(filePath: string): string {
  const base = filePath.split(/[/\\]/).pop() ?? filePath
  const dot = base.lastIndexOf('.')
  
  return dot > 0 ? base.slice(0, dot) : base

}

/**
 * Convierte un nombre de clase en PascalCase a un nombre de archivo en el case indicado
 * @param className Nombred de clase en PascalCase
 * @param style El estilo al que convertir el nombre de archivo
 */
export function classNameToFileName(className: string, style: CaseStyle): string {
  return toCase(className, style)
}


// ** HELPERS PARA Zeitwerk 💀 ----------------------------------

/**
 * Para un path de archivo relativo al autoload de Zeitwerk,
 * retorna las constantes correctas de Ruby en un array de strings PascalCase
 * 
 * ```plaintext
 * Ejemplos para: (root = "app"):
 *   app/models/invoice.rb                      -> ["Invoice"]
 *   app/models/billing/invoice.rb              -> ["Billing", "Invoice"]
 *   app/controllers/api/v1/users_controller.rb -> ["Api", "V1", "UsersController"]
 * ```
 * 
 * WATCH: Potencial incordio para incompatibilidad con Windows
 * 
 * @param absoluteFilePath 
 * @param workspaceRoot 
 * @param zeitwerkRoot 
 */
export function pathToZeitwerkConstant(
  absoluteFilePath: string,
  workspaceRoot: string,
  zeitwerkRoot: string
): string[] | null {

  const normalized = absoluteFilePath.replace(/\\/g, '/')
  const wsNorm = workspaceRoot.replace(/\\/g, '/').replace(/\/$/, '')
  const autoloadRoot = `${wsNorm}/${zeitwerkRoot.replace(/^\//, '').replace(/\/$/, '')}`

  if (!normalized.startsWith(autoloadRoot + '/')) return null

  const relative = normalized.slice(autoloadRoot.length + 1)
  const withoutExt = relative.replace(/\.rb$/, '')
  const segments = withoutExt.split('/')

  return segments.map(seg => toCase(seg, 'PascalCase'))

}

/**
 * Retorna true si el archivo de Ruby declara adecuadamente su constante según su ubicación
 * 
 * Acepta ambas formas de declaración comunes en Ruby
 * 
 * ```md
 *   • Compacta:  class Billing::Invoice  / module Billing::Invoice
 *   • Anidada:   module Billing\n  class Invoice
 * ```
 * @param text 
 * @param constantPath Un array de constantes separadas. Ej: `["Api", "V1", "UsersController"]`
 */
export function rubyFileDefinesConstant(text: string, constantPath: string[]): boolean {

  if (!constantPath.length) return true

  const fullConstant = constantPath.join('::')

  /**
   * Forma I: Compacta
   * 
   * Busca en todo el archivo
  */
  const compactRe = new RegExp(
    `\\b(?:class|module)\\s+${escapeRegex(fullConstant)}\\b`
  )
  if (compactRe.test(text)) return true
 
  /**
   * Forma II: Anidada
   * 
   * Busca en todo el archivo
  */
  if (constantPath.length === 1) {
    return new RegExp(`\\b(?:class|module)\\s+${escapeRegex(constantPath[0])}\\b`).test(text);
  }

  // WATCH: ??
  const modules = constantPath.slice(0, -1)
  const leaf = constantPath[constantPath.length - 1]

  const allModulesPresent: boolean = modules.every(mod => 
    new RegExp(`\\bmodule\\s+${escapeRegex(mod)}\\b`).test(text)
  )

  const leafPresent: boolean = new RegExp(`\\b(?:class|module)\\s+${escapeRegex(leaf)}\\b`).test(text)
  
  return allModulesPresent && leafPresent

}

function escapeRegex(s: string): string { 
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}