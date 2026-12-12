const children = (node) =>
  Object.entries(node).flatMap(([key, value]) =>
    (Array.isArray(value) ? value : [value])
      .filter((child) => child?.type)
      .map((child) => ({ child, key }))
  );

/**
 * The identifiers a parsed program reads from outside itself: not declarations, not names bound
 * in an enclosing function, block or catch, not property names or labels. Shared by the plan's
 * calculation scoping and the form events' names (step 6, 2, 2026-12-12).
 * @param {Object} syntax An acorn Program.
 * @returns {Array<{node: Object, parent: Object | null, key: string | null}>}
 */
export function collectFreeReferences(syntax) {
  const declarations = new WeakSet();
  const references = [];
  const makeScope = (parent, kind) => ({ parent, kind, names: new Set() });
  const bind = (pattern, scope) => {
    if (!pattern) return;
    if (pattern.type === 'Identifier') {
      declarations.add(pattern);
      scope.names.add(pattern.name);
    } else if (pattern.type === 'RestElement') bind(pattern.argument, scope);
    else if (pattern.type === 'AssignmentPattern') bind(pattern.left, scope);
    else if (pattern.type === 'ArrayPattern')
      for (const element of pattern.elements) bind(element, scope);
    else if (pattern.type === 'ObjectPattern')
      for (const property of pattern.properties)
        bind(property.type === 'RestElement' ? property.argument : property.value, scope);
  };
  const collect = (node, scope, parent = null, key = null) => {
    if (
      ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(node.type)
    ) {
      if (node.type === 'FunctionDeclaration') bind(node.id, scope);
      scope = makeScope(scope, 'function');
      bind(node.id, scope);
      for (const parameter of node.params) bind(parameter, scope);
    } else if (['ClassDeclaration', 'ClassExpression'].includes(node.type)) {
      if (node.type === 'ClassDeclaration') bind(node.id, scope);
      scope = makeScope(scope, 'block');
      bind(node.id, scope);
    } else if (
      [
        'BlockStatement',
        'CatchClause',
        'ForStatement',
        'ForInStatement',
        'ForOfStatement',
        'SwitchStatement',
      ].includes(node.type)
    ) {
      scope = makeScope(scope, 'block');
      if (node.type === 'CatchClause') bind(node.param, scope);
    }
    if (node.type === 'VariableDeclaration') {
      let owner = scope;
      if (node.kind === 'var')
        while (owner.parent && owner.kind !== 'function') owner = owner.parent;
      for (const declaration of node.declarations) bind(declaration.id, owner);
    }
    if (node.type === 'ImportDeclaration')
      for (const specifier of node.specifiers) bind(specifier.local, scope);
    if (node.type === 'Identifier') references.push({ node, scope, parent, key });
    for (const { child, key } of children(node)) collect(child, scope, node, key);
  };
  collect(syntax, makeScope(null, 'program'));
  return references.filter(({ node, scope, parent, key }) => {
    if (declarations.has(node)) return false;
    if (
      (['MemberExpression', 'Property', 'MethodDefinition', 'PropertyDefinition'].includes(
        parent?.type
      ) &&
        !parent.computed &&
        key === (parent.type === 'MemberExpression' ? 'property' : 'key')) ||
      key === 'label'
    )
      return false;
    let owner = scope;
    while (owner && !owner.names.has(node.name)) owner = owner.parent;
    return !owner;
  });
}
