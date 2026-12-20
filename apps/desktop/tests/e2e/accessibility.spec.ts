import {test, expect} from '@playwright/test';

test('the browser title and application brand identify VirtuFold', async ({page}) => {
  await page.goto('/');
  await expect(page).toHaveTitle('VirtuFold · Virtualization Manager');
  await expect(page.locator('.brand strong')).toHaveText('VirtuFold');
});

test('settings reflows at 320 CSS pixels without page overflow', async ({page}) => {
  await page.setViewportSize({width:320,height:900});
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button',{name:'Settings',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Appearance',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('theme selection and Escape retain keyboard focus on the trigger', async ({page}) => {
  await page.goto('/');
  const trigger=page.getByRole('button',{name:'Choose theme',exact:true});
  for (const theme of ['Dark','Light','High contrast']) {
    await trigger.focus();
    await page.keyboard.press('Enter');
    const option=page.locator('.theme-options').getByRole('button',{name:theme,exact:true});
    await option.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.theme-options')).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    await expect(page.locator('.theme-options')).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
});
