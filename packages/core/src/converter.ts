import fs from 'fs';
import path from 'path';
import { parse } from '@babel/parser';
import traverse from '@babel/traverse';
import * as t from '@babel/types';
import generator from '@babel/generator';
import { ConversionResult, ConversionWarning, CommandResult } from '@react-native-migration/contracts';

const VIEW_ELEMENTS = ['div', 'section', 'main'];
const TEXT_ELEMENTS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span'];
const BROWSER_EVENTS = ['onMouseOver', 'onMouseOut', 'onMouseEnter', 'onMouseLeave'];

export function convertProject(sourceDir: string, outDir: string): CommandResult<ConversionResult[]> {
  const results: ConversionResult[] = [];
  
  try {
    const absSource = path.resolve(sourceDir);
    const absOut = path.resolve(outDir);

    if (absOut.startsWith(absSource)) {
      return { success: false, error: 'Output directory cannot be inside source directory', operationId: 'convert' };
    }

    if (!fs.existsSync(absOut)) {
      fs.mkdirSync(absOut, { recursive: true });
    }

    function walk(dir: string) {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
        const fullPath = path.join(dir, entry.name);
        
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.isFile() && /\.(jsx|tsx)$/.test(entry.name)) {
          results.push(convertFile(fullPath, absSource, absOut));
        }
      }
    }

    walk(absSource);
    return { success: true, data: results, operationId: 'convert' };

  } catch (err: any) {
    return { success: false, error: err.message, operationId: 'convert' };
  }
}

export function convertFile(filePath: string, sourceRoot: string, outRoot: string): ConversionResult {
  const warnings: ConversionWarning[] = [];
  const code = fs.readFileSync(filePath, 'utf8');
  const relativePath = path.relative(sourceRoot, filePath);
  const outPath = path.resolve(outRoot, relativePath);

  // Prevent path traversal
  if (!outPath.startsWith(path.resolve(outRoot))) {
    return { success: false, sourceFile: filePath, warnings: [{ type: 'unsupported-element', message: 'Path traversal detected' }] };
  }

  let ast: any;
  try {
    ast = parse(code, {
      sourceType: 'module',
      plugins: ['jsx', 'typescript']
    });
  } catch (err: any) {
    return { success: false, sourceFile: filePath, warnings: [{ type: 'unsupported-element', message: 'Parse error' }] };
  }

  const rnImports = new Set<string>();

  traverse(ast, {
    JSXOpeningElement(pathNode) {
      const nameNode = pathNode.node.name;
      if (nameNode.type === 'JSXIdentifier') {
        const tagName = nameNode.name;
        
        if (VIEW_ELEMENTS.includes(tagName)) {
          nameNode.name = 'View';
          rnImports.add('View');
        } else if (TEXT_ELEMENTS.includes(tagName)) {
          nameNode.name = 'Text';
          rnImports.add('Text');
        } else if (tagName === 'button') {
          nameNode.name = 'Pressable';
          rnImports.add('Pressable');
        } else if (tagName === 'img') {
          const srcAttr = pathNode.node.attributes.find(a => a.type === 'JSXAttribute' && a.name.type === 'JSXIdentifier' && a.name.name === 'src');
          let safe = false;
          if (srcAttr && srcAttr.type === 'JSXAttribute') {
            if (srcAttr.value?.type === 'StringLiteral') {
              if (srcAttr.value.value.startsWith('http') || srcAttr.value.value.startsWith('data:')) {
                safe = true;
                srcAttr.name.name = 'source';
                // @ts-expect-error Babel AST version mismatch across monorepo packages
                srcAttr.value = t.jsxExpressionContainer(t.objectExpression([
                  t.objectProperty(t.identifier('uri'), srcAttr.value as t.Expression)
                ]));
              }
            } else if (srcAttr.value?.type === 'JSXExpressionContainer' && srcAttr.value.expression.type === 'CallExpression') {
              if (srcAttr.value.expression.callee.type === 'Identifier' && srcAttr.value.expression.callee.name === 'require') {
                safe = true;
                srcAttr.name.name = 'source';
              }
            }
          }
          
          if (safe) {
            nameNode.name = 'Image';
            rnImports.add('Image');
          } else {
            warnings.push({ type: 'unsafe-image', message: 'Image source could not be safely converted', line: pathNode.node.loc?.start.line });
          }
        }
      }

      pathNode.node.attributes.forEach(attr => {
        if (attr.type === 'JSXAttribute' && attr.name.type === 'JSXIdentifier') {
          if (attr.name.name === 'className') {
            warnings.push({ type: 'css-class', message: 'CSS classes are not supported in React Native', line: pathNode.node.loc?.start.line });
          }
          if (attr.name.name === 'onClick') {
            attr.name.name = 'onPress';
          }
          if (BROWSER_EVENTS.includes(attr.name.name)) {
            warnings.push({ type: 'browser-handler', message: `Browser event ${attr.name.name} is not supported`, line: pathNode.node.loc?.start.line });
          }
        }
      });
    },

    JSXClosingElement(pathNode) {
      const nameNode = pathNode.node.name;
      if (nameNode.type === 'JSXIdentifier') {
        const tagName = nameNode.name;
        if (VIEW_ELEMENTS.includes(tagName)) nameNode.name = 'View';
        else if (TEXT_ELEMENTS.includes(tagName)) nameNode.name = 'Text';
        else if (tagName === 'button') nameNode.name = 'Pressable';
        else if (tagName === 'img' && rnImports.has('Image')) nameNode.name = 'Image';
      }
    },

    JSXElement(pathNode) {
      const nameNode = pathNode.node.openingElement.name;
      if (nameNode.type === 'JSXIdentifier' && (nameNode.name === 'Pressable' || nameNode.name === 'button')) {
        const hasInvalidText = pathNode.node.children.some(child => {
          if (child.type === 'JSXText' && child.value.trim().length > 0) return true;
          return false;
        });
        if (hasInvalidText) {
          warnings.push({ type: 'nested-text', message: 'Button/Pressable contains bare text instead of a Text component', line: pathNode.node.loc?.start.line });
        }
      }
    },

    Identifier(pathNode) {
      if (['window', 'document', 'localStorage'].includes(pathNode.node.name)) {
        if (pathNode.parent.type !== 'MemberExpression' || (pathNode.parent as any).property !== pathNode.node) {
           warnings.push({ type: 'dom-api', message: `Browser API ${pathNode.node.name} used`, line: pathNode.node.loc?.start.line });
        }
      }
    }
  });

  if (rnImports.size > 0) {
    let existingRnImport: any = null;
    traverse(ast, {
      ImportDeclaration(pathNode) {
        if (pathNode.node.source.value === 'react-native') {
          existingRnImport = pathNode.node;
          pathNode.node.specifiers.forEach(spec => {
            if (spec.type === 'ImportSpecifier' && spec.imported.type === 'Identifier') {
              rnImports.add(spec.imported.name);
            }
          });
        }
      }
    });

    const specifiers = Array.from(rnImports).map(name => 
      t.importSpecifier(t.identifier(name), t.identifier(name))
    );

    if (existingRnImport) {
      existingRnImport.specifiers = specifiers;
    } else {
      const newImport = t.importDeclaration(specifiers, t.stringLiteral('react-native'));
      ast.program.body.unshift(newImport);
    }
  }

  const { code: outputCode } = generator(ast, { retainLines: true }, code);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, outputCode, 'utf8');

  return { success: true, sourceFile: filePath, outputFile: outPath, warnings };
}
