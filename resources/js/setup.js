import {
  initializePasswordToggles,
  initializeSetupBaseUrlFields,
  initializeSetupMysqlConnection,
} from './webtrees/forms/misc';
import TomSelect from 'tom-select/dist/js/tom-select.base.js';

window.TomSelect = TomSelect;

initializePasswordToggles(document);
initializeSetupBaseUrlFields(document);
initializeSetupMysqlConnection(document);

document.querySelectorAll('select').forEach((element) => {
  if (element instanceof HTMLSelectElement && !element.tomselect && (element.multiple || element.size <= 1)) {
    element.classList.add('tom-select');
    new TomSelect(element, {});
  }
});
