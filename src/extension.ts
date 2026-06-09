import * as vscode from 'vscode'
import * as path from 'path'
import * as fs from 'fs'

import { analyzeDocument } from './analyzer'
import { loadConfig, NamingConfig } from './config'

const configCache = new Map<string, { config: NamingConfig; mtime: number }>


export function activate(context: vscode.ExtensionContext) {

  const collection = vscode.languages.createDiagnosticCollection('conventionsMom')
  context.subscriptions.push(collection)

  // Análisis constante en apertura, guardado, y cambios
  const analyze = (document: vscode.TextDocument) => {
    const config = getConfig(document.uri)
    if (!config) return
    const diagnostics = analyzeDocument(document, config)
    collection.set(document.uri, diagnostics)
  }

  if (vscode.window.activeTextEditor) {
    analyze(vscode.window.activeTextEditor.document)
  }

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument(analyze),
    vscode.workspace.onDidSaveTextDocument(analyze),
    vscode.workspace.onDidChangeTextDocument(e => analyze(e.document)),
    vscode.workspace.onDidCloseTextDocument(doc => collection.delete(doc.uri))
  )

  // Observar el archivo de configuración por cambios en tiempo real y aplicar las restricciones a todos los archivos abiertos
  const watcher = vscode.workspace.createFileSystemWatcher('**/.momknowsbest.json')
  watcher.onDidChange(uri => {
    const workspaceRoot = getWorkspaceRoot(uri)
    if (workspaceRoot) configCache.delete(workspaceRoot)
    vscode.workspace.textDocuments.forEach(analyze)
  })
  context.subscriptions.push(watcher)

  // Comando: Inicializar un archivo de configuración json en el espacio de trabajo
  context.subscriptions.push(
    vscode.commands.registerCommand('conventionsMom.init', initConfig)
  )

  vscode.window.showInformationMessage('Conventions Mom activa ✨')

}


export function deactivate() {}

// ** Cargar configuración -------------------------

function getConfig(uri: vscode.Uri): NamingConfig | null {

  const workspaceFolder = vscode.workspace.getWorkspaceFolder(uri)
  if (!workspaceFolder) return null

  const root = workspaceFolder.uri.fsPath
  const configPath = path.join(root, '.momknowsbest.json')

  try {
    const stat = fs.statSync(configPath)
    const mtime = stat.mtimeMs
    const cached = configCache.get(root)

    if (cached && cached.mtime === mtime) return cached.config

    const raw = fs.readFileSync(configPath, 'utf-8')
    const config = loadConfig(JSON.parse(raw))
    configCache.set(root, { config, mtime })
    
    return config

  } catch {
    // Sin el archivo, saltar de manera silenciosa
    return null    
  }

}

function getWorkspaceRoot(uri: vscode.Uri): string | null {
  const folder = vscode.workspace.getWorkspaceFolder(uri)
  return folder ? folder.uri.fsPath : null
}


// ** Inicializador --------------------------------

// WATCH: Centralizar la verdad sobre el nombre del archivo
async function initConfig() {
  const folders = vscode.workspace.workspaceFolders
  if (!folders?.length) {
    vscode.window.showErrorMessage('Abre un workspace primero...')
    return
  }

  const profiles = ['spring-boot', 'nextjs', 'laravel', 'ruby-on-rails', 'generic-oop']
  const chosen = await vscode.window.showQuickPick(profiles, {
    placeHolder: "Elige un perfil base para .momknowsbest.json"
  })
  if (!chosen) return


  const dest = path.join(folders[0].uri.fsPath, '.momknowsbest.json')
  if (fs.existsSync(dest)) {
    const overwrite = await vscode.window.showWarningMessage(
      '.momknowsbest.json ya existe. ¿Sobreescribir?',
      'Sí, sobreescribir', 'No',
    )
    if (overwrite !== 'Sí, sobreescribir') return
  }

  const profilePath = path.join(__dirname, '..', 'profiles', `${chosen}.json`)
  fs.copyFileSync(profilePath, dest)
  const doc = await vscode.workspace.openTextDocument(dest)
  vscode.window.showTextDocument(doc)


}