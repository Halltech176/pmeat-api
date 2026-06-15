/** @param {import('plop').NodePlopAPI} plop */
module.exports = function configurePlop(plop) {
  const fs = require('fs');

  function pluralize(value) {
    if (value.endsWith('y') && !/[aeiou]y$/i.test(value)) return value.slice(0, -1) + 'ies';
    if (/(s|x|z|ch|sh)$/i.test(value)) return value + 'es';
    return value + 's';
  }

  function dashCase(value) {
    return String(value)
      .trim()
      .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
      .replace(/[\s_]+/g, '-')
      .replace(/-+/g, '-')
      .toLowerCase();
  }

  function snakeCase(value) {
    return dashCase(value).replace(/-/g, '_');
  }

  plop.setHelper('routePath', (value) => pluralize(dashCase(value)));
  plop.setHelper('tableName', (value) => pluralize(snakeCase(value)));

  function permissionActions(name) {
    const moduleName = dashCase(name);
    return ['create', 'read', 'update', 'delete'].map((operation) => `${moduleName}.${operation}`);
  }

  function permissionDescription(action) {
    const [moduleName, operation] = action.split('.');
    const label = moduleName
      .split('-')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
    return `${operation.charAt(0).toUpperCase() + operation.slice(1)} ${pluralize(label)}`;
  }

  plop.setActionType('appendModulePermissions', (answers) => {
    const filePath = 'src/modules/permissions/permission.dto.ts';
    const moduleName = dashCase(answers.name);
    const actions = permissionActions(answers.name);
    let source = fs.readFileSync(filePath, 'utf8');

    const lines = actions
      .filter((action) => !source.includes(`action: '${action}'`))
      .map(
        (action) =>
          `  { action: '${action}', description: '${permissionDescription(
            action,
          )}', module: '${moduleName}' },`,
      );

    if (lines.length === 0) return 'Module permissions already exist';

    source = source.replace(/\n\];\s*$/, `\n${lines.join('\n')}\n];\n`);
    fs.writeFileSync(filePath, source);
    return `Added ${lines.length} permission(s)`;
  });

  plop.setActionType('assignModulePermissionsToRoles', (answers) => {
    const selectedRoles = answers.permissionRoleTargets ?? [];
    if (selectedRoles.length === 0) return 'Skipped role permission assignment';

    const filePath = 'src/modules/roles/role.dto.ts';
    const actions = permissionActions(answers.name);
    let source = fs.readFileSync(filePath, 'utf8');

    for (const roleName of selectedRoles) {
      const roleStart = source.indexOf(`name: RoleNames.${roleName},`);
      if (roleStart === -1) continue;

      const permissionsStart = source.indexOf('permissions: [', roleStart);
      const permissionsEnd = source.indexOf(']', permissionsStart);
      if (permissionsStart === -1 || permissionsEnd === -1) continue;

      const currentBlock = source.slice(permissionsStart, permissionsEnd);
      const missingActions = actions.filter((action) => !currentBlock.includes(`'${action}'`));
      if (missingActions.length === 0) continue;

      const insertion = missingActions.map((action) => `      '${action}',`).join('\n');
      source = `${source.slice(0, permissionsEnd)}${insertion}\n${source.slice(permissionsEnd)}`;
    }

    fs.writeFileSync(filePath, source);
    return 'Updated default role permissions';
  });

  plop.setGenerator('module', {
    description:
      'Create a PMEAT module with DTO, Prisma repository, service, controller, routes, and tests',
    prompts: [
      {
        type: 'input',
        name: 'name',
        message: 'Module name:',
        validate(value) {
          return /^[A-Za-z][A-Za-z0-9 _-]*$/.test(String(value).trim())
            ? true
            : 'Use letters, numbers, spaces, hyphens, or underscores and start with a letter.';
        },
      },
      {
        type: 'checkbox',
        name: 'permissionRoleTargets',
        message: 'Assign generated CRUD permissions to which default roles?',
        choices: ['ADMIN', 'SUPERVISOR', 'PM', 'BA', 'LCI'],
        default: ['ADMIN'],
      },
    ],
    actions: [
      {
        type: 'add',
        path: 'src/modules/{{dashCase name}}/{{dashCase name}}.dto.ts',
        templateFile: 'plop-templates/module/module.dto.hbs',
      },
      {
        type: 'add',
        path: 'src/modules/{{dashCase name}}/{{dashCase name}}.repository.ts',
        templateFile: 'plop-templates/module/module.repository.hbs',
      },
      {
        type: 'add',
        path: 'src/modules/{{dashCase name}}/{{dashCase name}}.service.ts',
        templateFile: 'plop-templates/module/module.service.hbs',
      },
      {
        type: 'add',
        path: 'src/modules/{{dashCase name}}/{{dashCase name}}.controller.ts',
        templateFile: 'plop-templates/module/module.controller.hbs',
      },
      {
        type: 'add',
        path: 'src/modules/{{dashCase name}}/{{dashCase name}}.routes.ts',
        templateFile: 'plop-templates/module/module.routes.hbs',
      },
      {
        type: 'add',
        path: 'src/modules/{{dashCase name}}/{{dashCase name}}.service.test.ts',
        templateFile: 'plop-templates/module/module.service.test.hbs',
      },
      {
        type: 'add',
        path: 'prisma/models/{{dashCase name}}.prisma',
        templateFile: 'plop-templates/module/module.prisma.hbs',
      },
      {
        type: 'modify',
        path: 'src/app.ts',
        pattern: /(\/\/ PLOP_ROUTE_IMPORT)/,
        template:
          "import { {{camelCase name}}Routes } from './modules/{{dashCase name}}/{{dashCase name}}.routes';\n$1",
      },
      {
        type: 'modify',
        path: 'src/app.ts',
        pattern: /(  \/\/ PLOP_ROUTE_REGISTRATION)/,
        template: "  app.use(prefix + '/{{routePath name}}', {{camelCase name}}Routes);\n$1",
      },
      {
        type: 'appendModulePermissions',
      },
      {
        type: 'assignModulePermissionsToRoles',
      },
    ],
  });
};
