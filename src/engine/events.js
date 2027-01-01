import { runExpression } from './evaluator.js';
import { eventBuiltins } from '../builtins/registry.js';
import { ContextResolver } from './context-resolver.js';
import { WarningSystem } from './warning-system.js';
import { createEventSourceRegistry } from './event-source.js';
import { createUIRequestRegistry } from '../utilities/ui-requests.js';
import { copyEventData } from '../utilities/event-data.js';
import { getMessageBoxContinuation } from '../builtins/event/ui/messagebox.js';
import { eventOperationIssue, reportEventOperationIssue } from './event-policy.js';
import {
  bindEventBuiltins,
  closeEventOperationScope,
  createEventOperationScope,
  runInEventOperationScope,
} from './event-operation-scope.js';

// Global registry to track logged event handlers (development only)
const _loggedHandlers = new Set();

/**
 * EventManager handles form event registration and execution
 */
export class EventManager {
  constructor(schema = null, contextResolver = null, warningSystem = null, preparation = {}) {
    this.listeners = new Map(); // eventType -> Map<fieldKey, callback[]>
    this.eventContext = null;
    this.securityConfig = null;

    // Context resolution for scoped field access
    this.contextResolver = contextResolver || (schema ? new ContextResolver(schema) : null);
    this.warningSystem = warningSystem || new WarningSystem();
    this.schema = schema;
    this.callbackSources = createEventSourceRegistry(preparation.sourceCache);
    this.compilationCache = preparation.compilationCache;
    this.referenceSourceCache = preparation.referenceSourceCache;
    this.initializationIssues = [];
    this.uiRequests = createUIRequestRegistry();
    this.uiRequestOrigins = new Map();
  }

  /**
   * Called once during form initialization to register listeners
   * @param {string} eventCode - The event code to execute
   * @param {Object} context - The context for execution
   */
  initializeEventCode(eventCode, context) {
    this.eventContext = context;
    try {
      // Execute initialization once; retain authored callback source for scoped dispatch.
      this.executeEventCode(eventCode, context);
    } catch (error) {
      console.warn('[form0] Event code initialization failed:', error.message);
    }
  }

  /**
   * Execute event code to register listeners
   * @param {string} code - The event code
   * @param {Object} context - The execution context
   */
  executeEventCode(code, context) {
    const executionContext = {
      type: 'event',
      eventType: 'initialization',
      fieldName: null,
    };
    const scope = this.createOperationScope(executionContext, 'form.events.code');
    const scopedContext = bindEventBuiltins(context, eventBuiltins, scope);

    try {
      // Execute the code to register event listeners (same security as calculated fields).
      const prepared = this.callbackSources.prepare(code, scopedContext, true);
      const result = runInEventOperationScope(scope, () =>
        runExpression(prepared.code, prepared.context, this.securityConfig, true, this.schema, {
          sourceExpression: code,
          compileCache: this.compilationCache,
          onDiagnostic: (diagnostic) =>
            this.initializationIssues.push({
              code: 'initialization_failed',
              message: diagnostic.message,
            }),
        })
      );
      if (this.reportAsyncHandlerResult(result, executionContext, 'form.events.code')) {
        this.initializationIssues.push({
          code: 'async_handler_unsupported',
          message: 'Event initialization must be synchronous.',
        });
      }
    } finally {
      const operations = closeEventOperationScope(scope);
      if (operations.some((operation) => operation?.operation === 'INVALID')) {
        this.initializationIssues.push({
          code: 'invalid_context',
          message: 'INVALID() cannot run while registering event handlers.',
        });
      }
      this.processEventOperations(operations);
    }
  }

  createOperationScope(executionContext, handlerName) {
    return createEventOperationScope((operationName) => {
      this.emitHandlerWarning(
        'late_event_operation_discarded',
        executionContext,
        handlerName,
        operationName
      );
    });
  }

  prepareUIOperation(operation, event) {
    if (operation.operation !== 'MESSAGEBOX') return operation;
    const continuation = getMessageBoxContinuation(operation);
    if (!continuation) throw new TypeError('MESSAGEBOX requires a registered callback.');
    // Capture authored source now, while Hermes callback metadata is available.
    this.callbackSources.getSource(continuation.callback);
    const origin = copyEventData(event);
    const prepared = this.uiRequests.create(continuation.options, (reply) => ({
      callback: continuation.callback,
      event: origin,
      reply,
    }));
    this.uiRequestOrigins.set(prepared.params.requestId, origin.fieldKey);
    return prepared;
  }

  cancelUIRequests(fieldKey) {
    if (fieldKey === undefined) {
      this.uiRequests.cancelAll();
      this.uiRequestOrigins.clear();
      return;
    }
    for (const [id, field] of this.uiRequestOrigins)
      if (field === fieldKey) {
        this.uiRequests.cancel(id);
        this.uiRequestOrigins.delete(id);
      }
  }

  emitHandlerWarning(reason, executionContext, handlerName, operationName = null) {
    const eventName = executionContext.eventType;
    const messages = {
      async_handler_unsupported: `Event handler '${handlerName}' for event '${eventName}' returned a Promise or thenable.`,
      late_event_operation_discarded: `Event handler '${handlerName}' for event '${eventName}' attempted ${operationName || 'an event operation'} after its synchronous scope closed. The operation was discarded.`,
      async_handler_rejected: `Event handler '${handlerName}' for event '${eventName}' rejected after its synchronous scope closed.`,
    };

    this.warningSystem.emitWarning({
      type: 'EVENT_HANDLER_WARNING',
      reason,
      severity: reason === 'async_handler_rejected' ? 'error' : 'warning',
      message: messages[reason],
      suggestion:
        'Keep event handlers synchronous and create every event operation before the handler returns.',
      executionContext: { ...executionContext },
      fieldContext: {
        handlerName,
        ...(operationName ? { operationName } : {}),
      },
    });
  }

  reportAsyncHandlerResult(result, executionContext, handlerName) {
    if ((typeof result !== 'object' || result === null) && typeof result !== 'function') return;

    let then;
    try {
      then = result.then;
    } catch {
      this.emitHandlerWarning('async_handler_rejected', executionContext, handlerName);
      return true;
    }

    if (typeof then !== 'function') return;

    this.emitHandlerWarning('async_handler_unsupported', executionContext, handlerName);
    Promise.resolve(result).catch(() => {
      this.emitHandlerWarning('async_handler_rejected', executionContext, handlerName);
    });
    return true;
  }

  /**
   * Register an event listener
   * @param {string} eventType - The event type
   * @param {string} fieldKey - The field key or '*' for all fields
   * @param {Function} callback - The callback function
   */
  registerListener(eventType, fieldKey, callback) {
    if (!this.listeners.has(eventType)) {
      this.listeners.set(eventType, new Map());
    }

    const eventMap = this.listeners.get(eventType);
    if (!eventMap.has(fieldKey)) {
      eventMap.set(fieldKey, []);
    }

    eventMap.get(fieldKey).push(callback);
  }

  /**
   * Remove event listener(s)
   * @param {string} eventType - The event type
   * @param {string} fieldKey - The field key, or '*' for the event in every field
   * @param {Function} [callback] - Specific callback to remove, or undefined to remove all
   */
  removeListener(eventType, fieldKey, callback) {
    const eventMap = this.listeners.get(eventType);
    if (!eventMap) return;

    for (const key of fieldKey === '*' ? [...eventMap.keys()] : [fieldKey]) {
      const kept = callback
        ? (eventMap.get(key) || []).filter((listener) => listener !== callback)
        : [];
      if (kept.length) eventMap.set(key, kept);
      else eventMap.delete(key);
    }

    // Clean up empty event maps
    if (eventMap.size === 0) {
      this.listeners.delete(eventType);
    }
  }

  /**
   * An ON or OFF of a handler, with the function it means
   * @param {Object} operation - The operation descriptor
   * @param {Function} handler - The handler that asked for it
   */
  listenerOperation(operation, handler) {
    const { callback } = operation.params;
    if (!callback) return operation;
    const params = {
      ...operation.params,
      callback: this.callbackSources.resolve(callback, handler),
    };
    return { ...operation, params };
  }

  /**
   * Process ON/OFF operations during event execution
   * @param {Array} operations - Array of operation descriptors
   */
  processEventOperations(operations) {
    operations.forEach((operation) => {
      if (operation.type === 'EVENT_OPERATION') {
        const { operation: op, params } = operation;

        if (op === 'ON') {
          this.registerListener(params.eventType, params.fieldKey, params.callback);

          // Only log if this handler hasn't been logged before (prevents spam during development)
          const functionName = params.callback.name || 'function';
          const handlerKey = `${params.eventType}:${params.fieldKey}:${functionName}`;

          if (!_loggedHandlers.has(handlerKey)) {
            _loggedHandlers.add(handlerKey);

            // Format console output cleanly
            const isGlobalEvent = params.fieldKey === '*';
            const displayText = isGlobalEvent
              ? `ON('${params.eventType}', ${functionName})`
              : `ON('${params.eventType}', '${params.fieldKey}', ${functionName})`;
            console.log(`🔧 [EVENT HANDLER] Registered: ${displayText}`);
          }
        } else if (op === 'OFF') {
          this.removeListener(params.eventType, params.fieldKey, params.callback);

          // Always log OFF operations since they represent dynamic changes
          const isGlobalEvent = params.fieldKey === '*';
          const hasCallback = params.callback !== undefined;

          let displayText;
          if (isGlobalEvent) {
            displayText = hasCallback
              ? `OFF('${params.eventType}', ${params.callback.name || 'function'})`
              : `OFF('${params.eventType}')`;
          } else {
            displayText = hasCallback
              ? `OFF('${params.eventType}', '${params.fieldKey}', ${params.callback.name || 'function'})`
              : `OFF('${params.eventType}', '${params.fieldKey}')`;
          }
          console.log(`🔧 [EVENT HANDLER] Removed: ${displayText}`);

          // Clear logged handlers cache for removed handlers
          const prefix = `${params.eventType}:${isGlobalEvent ? '' : `${params.fieldKey}:`}`;
          const suffix = hasCallback ? `:${params.callback.name || 'function'}` : '';
          for (const key of _loggedHandlers) {
            if (key.startsWith(prefix) && key.endsWith(suffix)) _loggedHandlers.delete(key);
          }
        }
      }
    });
  }

  /**
   * Execute event handler with current form context
   * @param {Function} callback - The event handler function
   * @param {Object} event - The event object
   * @returns {*} The result of the event handler
   */
  executeHandlerWithContext(callback, event, scope, managed = null) {
    // Create execution context for this event
    const executionContext = {
      type: 'event',
      eventType: event.type,
      fieldName: event.fieldKey || null,
    };

    // Get the callback code for field reference analysis
    const callbackCode = managed?.source ?? this.callbackSources.getSource(callback);

    // Build scoped context if context resolver is available
    let contextWithEvent;
    if (managed) {
      contextWithEvent = managed.context;
    } else if (this.contextResolver && this.warningSystem) {
      contextWithEvent = this.buildScopedEventContext(
        this.eventContext,
        executionContext,
        event,
        callbackCode
      );
    } else {
      // Fallback to legacy context building for backward compatibility
      contextWithEvent = {
        ...this.eventContext,
        event: event,
      };
    }

    // Each branch above supplies a private execution context; the manager base stays untouched.
    contextWithEvent = bindEventBuiltins(contextWithEvent, eventBuiltins, scope, true);

    // Execute the callback function with the scoped context
    // This ensures EVAL() and other builtins have access to field values
    if (managed?.reply) contextWithEvent.__form0UIReply = managed.reply;
    this.callbackSources.nameDeclared(contextWithEvent);
    const functionCall = `(${callbackCode})(${managed?.reply ? '__form0UIReply' : 'event'})`;
    // Retain nested ON callbacks created during a handler without depending on toString (Hermes).
    const prepared = this.callbackSources.prepare(functionCall, contextWithEvent, true);
    return runInEventOperationScope(scope, () =>
      runExpression(prepared.code, prepared.context, this.securityConfig, true, this.schema, {
        sourceExpression: functionCall,
        compileCache: this.compilationCache,
        evaluateAsExpression: true,
        ...(managed?.reporting || {}),
      })
    );
  }

  /**
   * Build scoped event context with field access restrictions
   * @param {Object} baseContext - Base event context with helpers and field values
   * @param {Object} executionContext - Execution context for the event
   * @param {Object} event - Event object
   * @returns {Object} Scoped context with restricted field access
   */
  buildScopedEventContext(baseContext, executionContext, event, expressionCode) {
    // Separate field values from helpers/builtins
    const fieldValues = {};
    const helpers = {};

    for (const [key, value] of Object.entries(baseContext)) {
      if (key.startsWith('$')) {
        const fieldName = key.substring(1); // Remove $ prefix
        fieldValues[fieldName] = value;
      } else {
        helpers[key] = value;
      }
    }

    // Find which fields are actually referenced in the expression
    const referencedFields = this.extractFieldReferences(expressionCode);

    // Build scoped context
    const ctx = { ...helpers, event };

    // Track problematic fields that are actually accessed
    const restrictedAccessedFields = [];
    const notFoundAccessedFields = [];

    // Add scoped field access
    for (const [fieldName, value] of Object.entries(fieldValues)) {
      const accessLevel = this.contextResolver.resolveFieldAccess(executionContext, fieldName);

      if (accessLevel === 'accessible') {
        ctx[`$${fieldName}`] = value;
      } else if (accessLevel === 'restricted') {
        // Only add restricted fields to context if they're actually referenced
        if (referencedFields.has(fieldName)) {
          ctx[`$${fieldName}`] = undefined;
          restrictedAccessedFields.push(fieldName);
        }
        // If not referenced, don't add to context at all
      }
      // 'not_found' fields are not added to context at all
    }

    // Check for not_found fields that are actually referenced
    for (const fieldName of referencedFields) {
      // Check if this field was processed above (exists in fieldValues)
      if (!(fieldName in fieldValues)) {
        const accessLevel = this.contextResolver.resolveFieldAccess(executionContext, fieldName);
        if (accessLevel === 'not_found') {
          notFoundAccessedFields.push(fieldName);
          // Don't add to context - it will be undefined when accessed
        }
      }
    }

    // Emit warnings for restricted fields that are actually accessed
    restrictedAccessedFields.forEach((fieldName) => {
      const warning = this.contextResolver.generateAccessWarning(
        executionContext,
        fieldName,
        'restricted'
      );
      this.warningSystem.emitWarning(warning);
    });

    // Emit warnings for not_found fields that are actually accessed
    notFoundAccessedFields.forEach((fieldName) => {
      const warning = this.contextResolver.generateAccessWarning(
        executionContext,
        fieldName,
        'not_found'
      );
      this.warningSystem.emitWarning(warning);
    });

    return ctx;
  }

  /**
   * Extract field references from expression code (simple regex-based approach)
   * Skips field references inside EVAL() calls to avoid false positives from dynamic field construction
   * @param {string} code - The expression/code to analyze
   * @returns {Set<string>} Set of field names referenced in the code
   */
  extractFieldReferences(code) {
    const fieldReferences = new Set();

    // Remove content inside EVAL() calls to avoid false positives
    // This handles complex patterns like EVAL('string' + variable + 'more')
    const cleanedCode = this.removeEvalContents(code);

    // Simple regex to find $fieldname patterns in the cleaned code
    // This matches $ followed by valid JavaScript identifier characters
    const fieldRegex = /\$([a-zA-Z_][a-zA-Z0-9_]*)/g;
    let match;

    while ((match = fieldRegex.exec(cleanedCode)) !== null) {
      fieldReferences.add(match[1]); // Add the field name (without $)
    }

    return fieldReferences;
  }

  /**
   * Remove EVAL() function calls and their contents from code
   * Handles nested parentheses and complex expressions inside EVAL()
   * @param {string} code - The code to clean
   * @returns {string} Code with EVAL() contents removed
   */
  removeEvalContents(code) {
    let result = '';
    let i = 0;

    while (i < code.length) {
      // Look for EVAL pattern
      const evalMatch = code.substring(i).match(/^EVAL\s*\(/);
      if (evalMatch) {
        // Found EVAL(, add "EVAL()" to result and skip the entire call
        result += 'EVAL()';
        i += evalMatch[0].length;

        // Skip everything until we find the matching closing parenthesis
        let parenCount = 1;
        let inSingleQuote = false;
        let inDoubleQuote = false;
        let inBacktick = false;

        while (i < code.length && parenCount > 0) {
          const char = code[i];

          // Handle string literals (ignore parentheses inside strings)
          if (char === "'" && !inDoubleQuote && !inBacktick) {
            inSingleQuote = !inSingleQuote;
          } else if (char === '"' && !inSingleQuote && !inBacktick) {
            inDoubleQuote = !inDoubleQuote;
          } else if (char === '`' && !inSingleQuote && !inDoubleQuote) {
            inBacktick = !inBacktick;
          }

          // Only count parentheses when not inside strings
          if (!inSingleQuote && !inDoubleQuote && !inBacktick) {
            if (char === '(') {
              parenCount++;
            } else if (char === ')') {
              parenCount--;
            }
          }

          i++;
        }
      } else {
        // Not an EVAL call, add character to result
        result += code[i];
        i++;
      }
    }

    return result;
  }

  /**
   * Called when events are triggered
   * @param {string} eventType - The event type
   * @param {string} fieldKey - The field key (for field events)
   * @param {Object} eventMetadata - Additional event metadata
   * @returns {Array} Array of operation descriptors
   */
  trigger(eventType, fieldKey, eventMetadata, mode = 'edit') {
    const operations = [];
    const registrations = [];
    let rejectedBatch = false;
    const eventMap = this.listeners.get(eventType);

    if (!eventMap) return operations;

    // Build event object (placeholder structure for now)
    const event = {
      type: eventType,
      fieldKey: fieldKey,
      timestamp: Date.now(),
      // TODO: Add more metadata as needed
      ...eventMetadata,
      mode,
    };

    // Create execution context for operation validation
    const executionContext = {
      type: 'event',
      eventType: eventType,
      fieldName: fieldKey || null,
    };

    // Execute specific field listeners
    const fieldListeners = eventMap.get(fieldKey) || [];
    const wildcardListeners = eventMap.get('*') || [];

    [...fieldListeners, ...wildcardListeners].forEach((callback) => {
      const handlerName = callback.name || '<anonymous>';
      const scope = this.createOperationScope(executionContext, handlerName);
      let result;
      let collectedOps = [];
      try {
        // Execute the callback with current form context
        // This ensures EVAL() and other builtins have access to field values
        result = this.executeHandlerWithContext(callback, { ...event, mode }, scope);
      } catch (error) {
        // Simple error message for now
        console.warn(`[form0] Event listener failed: ${error.message}`);
      } finally {
        collectedOps = closeEventOperationScope(scope);
        const runtimeOps = [];
        for (const operation of collectedOps) {
          const rejected = eventOperationIssue(operation, mode, eventType);
          if (rejected) {
            rejectedBatch = true;
            reportEventOperationIssue(this.warningSystem, rejected, eventType);
          } else if (operation.type === 'EVENT_OPERATION')
            registrations.push(this.listenerOperation(operation, callback));
          else runtimeOps.push(operation);
        }

        // Validate operations against context restrictions before adding them
        const validOps = this.validateOperations(runtimeOps, executionContext);
        if (validOps.length !== runtimeOps.length) rejectedBatch = true;
        operations.push(...validOps);

        // Listener updates are committed after the entire permitted dispatch, never sent to hosts.
      }

      try {
        this.reportAsyncHandlerResult(result, executionContext, handlerName);
        // For backward compatibility, still handle returned operations
        if (
          typeof result?.type === 'string' &&
          result.type.endsWith('_OPERATION') &&
          !collectedOps.includes(result)
        ) {
          const rejected = eventOperationIssue(result, mode, eventType);
          if (rejected) {
            rejectedBatch = true;
            reportEventOperationIssue(this.warningSystem, rejected, eventType);
          } else if (result.type === 'EVENT_OPERATION')
            registrations.push(this.listenerOperation(result, callback));
          else {
            const validOps = this.validateOperations([result], executionContext);
            if (!validOps.length) rejectedBatch = true;
            operations.push(...validOps);
          }
        }
      } catch (error) {
        console.warn(`[form0] Event listener failed: ${error.message}`);
      }
    });

    if (rejectedBatch) return [];
    this.processEventOperations(registrations);
    const created = [];
    try {
      return operations.map((operation) => {
        const prepared = this.prepareUIOperation(operation, event);
        if (prepared.operation === 'MESSAGEBOX') created.push(prepared.params.requestId);
        return prepared;
      });
    } catch {
      for (const id of created) {
        this.uiRequests.cancel(id);
        this.uiRequestOrigins.delete(id);
      }
      return [];
    }
  }

  /**
   * Validate operations against context restrictions
   * Filters out invalid field operations and generates warnings for them
   * @param {Array} operations - Array of operation objects to validate
   * @param {Object} executionContext - Current execution context
   * @returns {Array} Array of valid operations
   */
  validateOperations(operations, executionContext) {
    if (!this.contextResolver || !this.warningSystem) {
      return operations; // No validation available, return all operations
    }

    const validOperations = [];

    operations.forEach((operation) => {
      // Only validate field operations that access fields
      if (operation.type === 'FIELD_OPERATION' && operation.operation === 'SETVALUE') {
        const fieldName = operation.params.fieldDataName;
        const accessLevel = this.contextResolver.resolveFieldAccess(executionContext, fieldName);

        if (accessLevel === 'accessible') {
          // Field is accessible, operation is valid
          validOperations.push(operation);
        } else {
          // Field is not accessible, generate warning and block operation
          const reason = accessLevel === 'not_found' ? 'not_found' : 'restricted';
          const warning = this.contextResolver.generateAccessWarning(
            executionContext,
            fieldName,
            reason
          );
          this.warningSystem.emitWarning(warning);
        }
      } else {
        // Non-field operations (like ALERT) are always valid
        validOperations.push(operation);
      }
    });

    return validOperations;
  }
}
