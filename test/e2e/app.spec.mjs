import {test,expect} from '@playwright/test';

test('demo generates an editable template and exports a vector PDF',async({page})=>{
 const pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));
 await page.goto('/');
 await page.locator('#demo').click();
 await page.locator('#generate').click();
 await expect(page.locator('#downloadPdf')).toBeEnabled({timeout:60000});
 await expect(page.locator('#palette .swatch').first()).toBeVisible();
 await page.locator('#preview').scrollIntoViewIfNeeded();
 const canvasBox=await page.locator('#preview').boundingBox();
 await page.locator('#preview').click({position:{x:canvasBox.width/2,y:canvasBox.height/2}});
 await expect(page.locator('#selectionInfo')).toContainText('Bölge');
 await page.locator('#moveLabelMode').click();
 await expect(page.locator('#moveLabelMode')).toHaveClass(/active/);
 await page.locator('#preview').click({position:{x:100,y:100}});
 await expect(page.locator('#moveLabelMode')).not.toHaveClass(/active/);
 await page.locator('#paintMode').click();
 await expect(page.locator('#paintMode')).toHaveClass(/active/);
 await page.locator('#preview').click({position:{x:100,y:100}});
 await expect(page.locator('#undo')).toBeEnabled();
 await page.locator('#undo').click();
 const downloadPromise=page.waitForEvent('download');
 await page.locator('#downloadPdf').click();
 const download=await downloadPromise;
 expect(download.suggestedFilename()).toBe('colovario-print-template.pdf');
 expect(pageErrors).toEqual([]);
});

test('a saved project restores its source image, generated template and settings',async({page})=>{
 const pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));
 const title='E2E project '+Date.now();
 await page.goto('/');
 await page.locator('#demo').click();
 await expect(page.locator('#imageInfo')).toContainText('demo');
 await page.locator('#canvasSize').selectOption('30x40');
 await page.locator('#fitMode').selectOption('contain');
 await page.locator('#maxWidthMm').fill('75');
 await page.locator('#maxHeightMm').fill('90');
 await page.locator('#generate').click();
 await expect(page.locator('#downloadPdf')).toBeEnabled({timeout:60000});
 await page.locator('#saveProject').click();
 await expect(page.locator('#projectDialog')).toBeVisible();
 await page.locator('#projectTitle').fill(title);
 await page.locator('#projectDialog button[value="save"]').click();
 await expect(page.locator('#projectDialog')).toBeHidden();
 await expect(page.locator('#projects')).toContainText(title);
 const item=page.locator('.project-item').filter({hasText:title});
 await expect(item).toContainText('görsel kayıtlı');
 await expect(item).toContainText('şablon kayıtlı');
 await item.locator('button[data-project]').click();
 await expect(page.locator('#message')).toContainText('Kaydedilmiş şablon ve düzenlemeler geri yüklendi');
 await expect(page.locator('#imageInfo')).toContainText('kayıtlı görsel');
 await expect(page.locator('#downloadPdf')).toBeEnabled();
 await expect(page.locator('#canvasSize')).toHaveValue('30x40');
 await expect(page.locator('#fitMode')).toHaveValue('contain');
 await expect(page.locator('#maxWidthMm')).toHaveValue('75');
 await expect(page.locator('#maxHeightMm')).toHaveValue('90');
 await item.locator('button[data-delete]').click();
 await expect(pageErrors).toEqual([]);
 await expect(page.locator('.project-item').filter({hasText:title})).toHaveCount(0);
});

test('maximum physical region dimensions are reported for manual splitting',async({page})=>{
 await page.goto('/');
 await page.locator('#demo').click();
 await page.locator('#maxWidthMm').fill('1');
 await page.locator('#generate').click();
 await expect(page.locator('#summary')).toContainText('bölge maksimum ölçüyü aşıyor',{timeout:60000});
 await expect(page.locator('#message')).toContainText('Fırça moduyla');
});
test('mobile workspace fits a narrow viewport without horizontal overflow',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/');
 const width=await page.evaluate(()=>document.documentElement.scrollWidth);
 expect(width).toBeLessThanOrEqual(390);
});

test('a stale failed project load cannot overwrite a newer project result',async({page})=>{
 let markSlowStarted;
 const slowStarted=new Promise(resolve=>{markSlowStarted=resolve});
 await page.route('**/api/projects',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({items:[{id:'slow',title:'Slow project',hasImage:false,hasTemplate:false},{id:'fast',title:'Fast project',hasImage:false,hasTemplate:false}],count:2})}));
 await page.route('**/api/projects/slow',async route=>{markSlowStarted();await new Promise(resolve=>setTimeout(resolve,250));await route.abort('failed')});
 await page.route('**/api/projects/fast',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({item:{settings:{},hasImage:false,hasTemplate:false}})}));
 await page.goto('/');
 await page.locator('#loadProjects').click();
 const slow=page.locator('.project-item').filter({hasText:'Slow project'});
 const fast=page.locator('.project-item').filter({hasText:'Fast project'});
 await slow.locator('button[data-project]').click();
 await slowStarted;
 await fast.locator('button[data-project]').click();
 await expect(page.locator('#message')).toContainText('Proje ve görsel yüklendi.');
 await page.waitForTimeout(350);
 await expect(page.locator('#message')).toContainText('Proje ve görsel yüklendi.');
 await expect(page.locator('#message')).not.toContainText('Proje yüklenemedi');
});
