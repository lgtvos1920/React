import fs from 'fs';
import path from 'path';
import { convertProject, convertFile } from '../converter';

describe('Converter', () => {
  const sourceDir = path.join(__dirname, 'test-source');
  const outDir = path.join(__dirname, 'test-out');

  beforeAll(() => {
    fs.mkdirSync(sourceDir, { recursive: true });
    
    // Test case 1: Standard conversion
    fs.writeFileSync(path.join(sourceDir, 'Comp1.jsx'), `
      export const Comp1 = () => (
        <div className="test">
          <h1>Hello</h1>
          <button onClick={() => {}}>Click Me</button>
        </div>
      );
    `);

    // Test case 2: Idempotency (already RN)
    fs.writeFileSync(path.join(sourceDir, 'Comp2.jsx'), `
      import { View, Text } from 'react-native';
      export const Comp2 = () => (
        <View>
          <Text>Hello</Text>
        </View>
      );
    `);

    // Test case 3: Nested Text in button error
    fs.writeFileSync(path.join(sourceDir, 'Comp3.jsx'), `
      export const Comp3 = () => (
        <button>Direct Text</button>
      );
    `);

    // Test case 4: Safe image and browser APIs
    fs.writeFileSync(path.join(sourceDir, 'Comp4.jsx'), `
      export const Comp4 = () => {
        console.log(window.location);
        return <img src="https://example.com/img.png" onMouseOver={() => {}} />;
      };
    `);
    
    // Test case 5: Unsafe image
    fs.writeFileSync(path.join(sourceDir, 'Comp5.jsx'), `
      export const Comp5 = () => (
        <img src="/local/path.png" />
      );
    `);
  });

  afterAll(() => {
    fs.rmSync(sourceDir, { recursive: true, force: true });
    fs.rmSync(outDir, { recursive: true, force: true });
  });

  it('prevents path traversal in output', () => {
    const res = convertProject(sourceDir, path.join(sourceDir, '..', 'test-source'));
    expect(res.success).toBe(false);
  });

  it('converts div, h1, button to RN components', () => {
    const res = convertFile(path.join(sourceDir, 'Comp1.jsx'), sourceDir, outDir);
    expect(res.success).toBe(true);
    
    const outputCode = fs.readFileSync(res.outputFile!, 'utf8');
    expect(outputCode).toContain('import { View, Text, Pressable } from "react-native";');
    expect(outputCode).toContain('<View');
    expect(outputCode).toContain('<Text');
    expect(outputCode).toContain('<Pressable onPress=');
    expect(res.warnings!.some((w: any) => w.type === 'css-class')).toBe(true);
  });

  it('is idempotent on already converted files', () => {
    const res = convertFile(path.join(sourceDir, 'Comp2.jsx'), sourceDir, outDir);
    expect(res.success).toBe(true);
    const outputCode = fs.readFileSync(res.outputFile!, 'utf8');
    expect(outputCode.match(/import { View, Text }/g)?.length).toBe(1);
  });

  it('warns about invalid nested text in buttons', () => {
    const res = convertFile(path.join(sourceDir, 'Comp3.jsx'), sourceDir, outDir);
    expect(res.warnings!.some((w: any) => w.type === 'nested-text')).toBe(true);
  });

  it('converts safe images and warns on browser APIs/events', () => {
    const res = convertFile(path.join(sourceDir, 'Comp4.jsx'), sourceDir, outDir);
    const outputCode = fs.readFileSync(res.outputFile!, 'utf8');
    expect(outputCode).toContain('<Image source={{');
    expect(outputCode).toContain('uri: "https://example.com/img.png"');
    
    expect(res.warnings!.some((w: any) => w.type === 'dom-api')).toBe(true);
    expect(res.warnings!.some((w: any) => w.type === 'browser-handler')).toBe(true);
  });

  it('warns on unsafe images without converting', () => {
    const res = convertFile(path.join(sourceDir, 'Comp5.jsx'), sourceDir, outDir);
    const outputCode = fs.readFileSync(res.outputFile!, 'utf8');
    expect(outputCode).toContain('<img src="/local/path.png"'); // Did not convert
    expect(res.warnings!.some((w: any) => w.type === 'unsafe-image')).toBe(true);
  });

  it('supports operation cancellation via AbortSignal', () => {
    const ac = new AbortController();
    ac.abort();
    const res = convertProject(sourceDir, path.join(__dirname, 'test-cancel-out'), { signal: ac.signal });
    expect(res.success).toBe(false);
    expect(res.error).toContain('Conversion cancelled by operation signal');
  });

  it('enforces generated-output containment without altering source directory', () => {
    const containOut = path.join(__dirname, 'test-contain-out');
    const res = convertProject(sourceDir, containOut);
    expect(res.success).toBe(true);
    expect(fs.existsSync(containOut)).toBe(true);
    // Verify source files were untouched and zero output folders appeared inside sourceDir
    const sourceChildren = fs.readdirSync(sourceDir);
    expect(sourceChildren).not.toContain('test-contain-out');
    expect(sourceChildren).not.toContain('build');
    fs.rmSync(containOut, { recursive: true, force: true });
  });
});
