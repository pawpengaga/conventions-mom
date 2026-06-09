/**
 * Analizador del código en base a las reglas impuestas en las etapas anteriores
 */

import * as vscode from 'vscode'
import * as path from 'path'
import { NamingConfig, ClassRule, LanguageProfile } from './config'
import { suggestName, fileStem, classNameToFileName, pathToZeitwerkConstant, rubyFileDefinesConstant } from './casing'

// ** API Pública para extensión -------------------------

export function analyzeDocument(
  document: vscode.TextDocument,
  config: NamingConfig
): vscode.Diagnostic[] {
  const profile = findProfile(document.languageId, config)
  if (!profile) return []

  const diagnostics: vscode.Diagnostic[] = []
  const text = document.getText()

  // I. Reglas para Clase/Tipo
  for (const rule of profile.classRules) {
    diagnostics.push(...checkClassRule(document, text, rule))
  }

  // II. Reglas para nombres de archivo
  if (profile.fileRules?.length) {
    const workspaceRoot = vscode.workspace.getWorkspaceFolder(document.uri)?.uri.fsPath ?? ''
    diagnostics.push(...checkFileRules(document, text, profile, workspaceRoot))
  }

  return diagnostics

}

// ** Matching de profiles -------------------------

function findProfile(languageId: string, config: NamingConfig): LanguageProfile | null {
  return config.profiles.find(p => p.languageIds.includes(languageId)) ?? null
}

// ** Checker para reglas de Clase -------------------------

function checkClassRule(
  document: vscode.TextDocument,
  text: string,
  rule: ClassRule
): vscode.Diagnostic[] {
  
  const diagnostics: vscode.Diagnostic[] = []

  /**
   * Regex para declaraciones: Captura el nombre que viene después de las keywords proporcionadas
   * 
   * Ejemplo
   * 
   * ```plaintext
   * declarationPattern "abstract class" -> /\babstract\s+class\s+(\w+)/g
   * ```
   * 
   */
  const keyWordPattern = rule.declarationPattern
    .trim()
    .replace(/\s+/g, '\\s+')

  let declarationRegex: RegExp
  try {
    declarationRegex = new RegExp(`\\b${keyWordPattern}\\s+([A-Za-z_$][A-Za-z0-9_$]*)`, 'g')
  } catch {
    // WATCH: Hacer a futuro una gestión más explícita de este error
    return [] // Ante un mal regex en la configuración, no devolver nada
  }

  let nameRegex: RegExp
  try {
    nameRegex = new RegExp(`^${rule.namePattern}$`)
  } catch {
    return [] // Lo mismo que arriba
  }

  let match: RegExpExecArray | null
  while ((match = declarationRegex.exec(text)) !== null) {
    const fullMatch = match[0]
    const name = match[1]

    if (nameRegex.test(name)) continue // Salida del while al cumplir

    // Localizar el nombred dentro del match
    const nameOffset = match.index + fullMatch.lastIndexOf(name)
    const range = new vscode.Range(
      document.positionAt(nameOffset),
      document.positionAt(nameOffset + name.length)
    )

    // El nombre sugerido
    const suggested = suggestName(name, {
      expectedCase: rule.expectedCase,
      requiredPrefix: rule.requiredPrefix,
      requiredSuffix: rule.requiredSuffix
    })

    // Convertir lo gestionado por el programa a flags que vscode pueda entender
    const severity =
      rule.severity === 'warning'
        ? vscode.DiagnosticSeverity.Warning
        : vscode.DiagnosticSeverity.Error

    const diagnostic = new vscode.Diagnostic(
      range,
      buildMessage(name, suggested, rule.message),
      severity
    )
    diagnostic.source = 'Conventions Mom'
    diagnostics.push(diagnostic)
  }

  return diagnostics

}

// ** Checker para reglas de archivo -------------------------

function checkFileRules(
  document: vscode.TextDocument,
  text: string,
  profile: LanguageProfile,
  workspaceRoot: string
): vscode.Diagnostic[] {

  const diagnostics: vscode.Diagnostic[] = []
  const filePath = document.uri.fsPath
  const stem = fileStem(filePath)

  for(const fileRule of profile.fileRules ?? []) {
    if (!globMatch(fileRule.glob, filePath)) continue

    const severity =
      fileRule.severity === 'warning'
        ? vscode.DiagnosticSeverity.Warning
        : vscode.DiagnosticSeverity.Error

    // Checkeo de casing, obtiene primero de una lista y luego valida
    const caseRegex = caseStyleToRegex(fileRule.expectedCase)
    if (!caseRegex.test(stem)) {
      const suggested = classNameToFileName(stem, fileRule.expectedCase)
      const diag = new vscode.Diagnostic(
        new vscode.Range(0,0,0,0),
        buildMessage(
          stem,
          suggested,
          `El archivo debe usar ${fileRule.expectedCase} (esperado: "${suggested}.${ext(filePath)}")`
        ),
        severity
      )
      diag.source = 'Conventions Mom'
      diagnostics.push(diag)
    }

    // El nombre de archivo debe hacer match con la clase definida dentro del mismo (El modo Zeitwerk no aplica...)
    if (fileRule.mustMatchClassName && !fileRule.zeitwerkRoot) {
      const primaryClass = extractPrimaryClassName(text, profile)
      if (primaryClass) {
        const expected = classNameToFileName(primaryClass, fileRule.expectedCase)
        if (stem !== expected) {
          const diag = new vscode.Diagnostic(
            new vscode.Range(0,0,0,0),
            `El archivo se llama "${stem}" pero la clase principal es "${primaryClass}" -> debería llamarse "${expected}.${ext(filePath)}"`,
            severity
          )
          diag.source = 'Conventions Mom'
          diagnostics.push(diag)
        }
      }
    }

    // Modo Zeitwerk, lee el archivo y se asegura que las constantes estén correctamente declaradas
    if (fileRule.zeitwerkRoot && workspaceRoot) {
      const expectedConstant = pathToZeitwerkConstant(filePath, workspaceRoot, fileRule.zeitwerkRoot)
      if (expectedConstant && !rubyFileDefinesConstant(text, expectedConstant)) {
        const constantStr = expectedConstant.join('::')
        const diag = new vscode.Diagnostic(
          new vscode.Range(0,0,0,0),
          `Zeitwerk espera que este archivo defina "${constantStr}" (por su ruta), pero no se encontró esa constante. ` +
          `Declárala como "class ${constantStr}" o como módulos anidados: ${expectedConstant.slice(0, -1).map(m => `module ${m}`).join(' > ')} > class ${expectedConstant[expectedConstant.length - 1]}`,
          severity
        )
        diag.source = 'Conventions Mom (Zeitwerk)'
        diagnostics.push(diag)
      }
    }
  }

  return diagnostics

}



// ** Helpers -------------------------

function buildMessage(badName: string, suggested: string, ruleMessage: string): string {
  if (suggested && suggested !== badName) {
    return `${ruleMessage}. "${badName}" -> sugerido: "${suggested}"`
  }
  return ruleMessage
}

/**
 * Extrae la primera clase declarada dentro del archivo de texto
 */
function extractPrimaryClassName(text: string, profile: LanguageProfile): string | null {

  for (const rule of profile.classRules) {
    const keyWordPattern = rule.declarationPattern.trim().replace(/\s+/g, '\\s+')
    try {
      const re = new RegExp(`\\b${keyWordPattern}\\s+([A-Za-z_$][A-Za-z0-9_$]*)`, '')
      const m = text.match(re)
      if (m?.[1]) return m[1]
    } catch {
      continue
    }
  }

  return null

}

const CASE_REGEXES: Record<string, RegExp> = {
  PascalCase:            /^[A-Z][a-zA-Z0-9]*$/,
  camelCase:             /^[a-z][a-zA-Z0-9]*$/,
  snake_case:            /^[a-z][a-z0-9_]*$/,
  SCREAMING_SNAKE_CASE:  /^[A-Z][A-Z0-9_]*$/,
  'kebab-case':          /^[a-z][a-z0-9-]*$/,
}

function caseStyleToRegex(style: string): RegExp {
  return CASE_REGEXES[style] ?? /^.+$/
}

/**
 * Soporte para matching de globs incluyendo `**` y `*`
 */
function globMatch(glob: string, filePath: string): boolean {

  const normalized = filePath.replace(/\\/g, '/')
  const pattern = glob
    .replace(/\./g, '\\.')
    .replace(/\*\*/g, '§§')
    .replace(/\*/g, '[^/]*')
    .replace(/§§/g, '.*')

  try {
    return new RegExp(`(^|/)${pattern}$`).test(normalized)
  } catch {
    return false
  }

}

function ext(filePath: string): string {
  return path.extname(filePath).slice(1)
}