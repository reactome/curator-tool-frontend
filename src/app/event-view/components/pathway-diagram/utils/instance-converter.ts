/**
 * This script is used to handle the converting from Instance to data objects needed by cytoscape.js.
 */

import { Core, EdgeDefinition, NodeDefinition } from 'cytoscape';
import { DiagramService } from "ngx-reactome-diagram";
import { EDGE_POINT_CLASS, INPUT_HUB_CLASS, Instance, OUTPUT_HUB_CLASS, RENDERING_CONSTS } from "src/app/core/models/reactome-instance.model";
import { HyperEdge } from "./hyperedge";
import { getFreeNodeId } from "./node-alias";
import { PathwayDiagramUtilService } from "./pathway-diagram-utils";
import { Injectable } from '@angular/core';

// Entities that are not shared between reactions. This is the list the desktop curator tool's automatic
// layout hides (org.gk.pathwaylayout.Utils.fetchHiddenEntities()).
const UNSHARED_ENTITY_NAMES = new Set(['ATP', 'ADP', 'H2O', 'H+', 'O2', 'electron', 'H2', 'NAD', 'NADH']);

// Match on the displayName with its trailing compartment (e.g., "ATP [cytosol]") removed.
export function isUnsharedEntity(pe: Instance): boolean {
    const name = pe.displayName?.replace(/\s*\[[^\]]*\]$/, '');
    return name !== undefined && UNSHARED_ENTITY_NAMES.has(name);
}

// The cytoscape class the ngx-reactome-cytoscape-style stylesheet paints red (node.PhysicalEntity.disease,
// node.Pathway.disease, edge.disease).
export const DISEASE_CLASS = 'disease';

/**
 * True if the instance has its 'disease' attribute set. Elements drawn for such an instance (an entity's node,
 * or every segment of a reaction) get DISEASE_CLASS so they are red as soon as they are drawn.
 *
 * Bug history: elements drawn in the editor were never given this class. When a diagram is loaded, the
 * ngx-reactome-diagram library adds it from the JSON's isDisease flag, but the backend sets that flag only from
 * a red lineColor in the uploaded XML. So a disease reaction drawn here stayed black until the diagram was
 * uploaded and reloaded, and curators could not tell that they had drawn a disease reaction.
 *
 * Note that a participant taken from a reaction's attribute is only a reference with no attributes. Its
 * 'disease' value must be copied over from the fully loaded instance first, as
 * InstanceUtilities.fillRenderInfoForReactionParticipants() does, or this returns false.
 */
export function isDiseaseInstance(inst: Instance | undefined): boolean {
    const disease = inst?.attributes?.get('disease');
    if (Array.isArray(disease))
        return disease.length > 0;
    return !!disease;
}

@Injectable()
export class InstanceConverter {
    
    constructor() { }

    convertCompartmentToNodes(compartment: Instance, 
        utils: PathwayDiagramUtilService,
        cy: Core
    ) {
        // Follow the logic in the Java tool to see if two layers are needed
        const newNodes = [];
        const nodeId = this.getCompartmentNodeId(compartment.dbId, cy);
        if (compartment.displayName?.endsWith('membrane')) {
            const compartmentNode = this.createNodeForInstance(compartment, cy, utils.diagramService!, nodeId, false);
            compartmentNode.addClass('outer');
            // Need to expand the node width
            compartmentNode.data('width', RENDERING_CONSTS.DEFAULT_COMPARTMENT_WIDTH);
            compartmentNode.data('height', RENDERING_CONSTS.DEFAULT_COMPARTMENT_HEIGHT);
            // Put the text at the center for the time being
            compartmentNode.data('textX', -compartmentNode.data('width') / 2);
            compartmentNode.data('textY', -compartmentNode.data('height') / 2);
            //TODO: The txt cannot be selected when the compartment is created first.
            newNodes.push(compartmentNode);
        }
        else {
            // Make sure adding outerNode first so that we can select inner node
            const outerNode = this.createNodeForInstance(compartment, cy, utils.diagramService!, nodeId + '-outer', false);
            outerNode.addClass('outer');
            // Need to expand the node width
            outerNode.data('width', RENDERING_CONSTS.DEFAULT_COMPARTMENT_WIDTH + 2 * RENDERING_CONSTS.RECTANGLE_DIST);
            outerNode.data('height', RENDERING_CONSTS.DEFAULT_COMPARTMENT_HEIGHT + 2 * RENDERING_CONSTS.RECTANGLE_DIST);

            // Put the text at the center for the time being
            outerNode.data('textX', -outerNode.data('width') / 2);
            outerNode.data('textY', -outerNode.data('height') / 2);

            newNodes.push(outerNode);

            const innerNode = this.createNodeForInstance(compartment, cy, utils.diagramService!, nodeId + '-inner', false);
            innerNode.addClass('inner');
            // Need to expand the node width
            innerNode.data('width', RENDERING_CONSTS.DEFAULT_COMPARTMENT_WIDTH);
            innerNode.data('height', RENDERING_CONSTS.DEFAULT_COMPARTMENT_HEIGHT);
            newNodes.push(innerNode);
        }
        newNodes.forEach(node => this.centerNode(node, cy))
        // Stack it among the other compartments; this also puts the inner layer above the outer one
        utils.updateCompartmentZOrder(cy);
        const collection = cy.collection(newNodes);
        // De-select whatever
        cy.$(':selected').unselect();
        collection.select();
        return collection;
    }

    private getCompartmentNodeId(reactomeId: number, cy: Core) {
        let id = reactomeId + '';
        let node = cy.getElementById(id);
        if (!node || node.length === 0)
            return id;
        let count = 1;
        while (true) {
            id = reactomeId + '_' + count;
            node = cy.getElementById(id);
            if (!node || node.length === 0)
                return id;
            count ++;
        }
    }

    private centerNode(node: any, cy: Core) {
        // Let put it at the center
        let extent = cy.extent();
        let centerX = (extent.x1 + extent.x2) / 2;
        let centerY = (extent.y1 + extent.y2) / 2;
        node.position({
            x: centerX,
            y: centerY
        });
    }

    /**
     * Convert the pathway Instance into a node having process type.
     * @param pathway 
     * @param utils 
     * @param cy 
     */
    convertPathwayToNode(pathway: Instance,
        utils: PathwayDiagramUtilService,
        cy: Core
    ) {
        const processNode = this.createNodeForInstance(pathway, cy, utils.diagramService!);
        this.centerNode(processNode, cy);
        // Need to expand the node width
        processNode.data('width', processNode.data('width') * 1.5);
        processNode.data('height', processNode.data('height') * 1.5);
        const collection = cy.collection([processNode]);
        // De-select whatever
        cy.$(':selected').unselect();
        collection.select();
    }

    /**
     * Convert the instance, which should be a ReactionLikeEvent, into the passed HyperEdge.
     * @param hyperEdge 
     * @param instance 
     * @param utils 
     * @param cy 
     */
    convertReactionToHyperEdge(
        hyperEdge: HyperEdge, 
        instance: Instance,
        utils: PathwayDiagramUtilService,
        cy: Core
    ) {
        // Create input nodes
        const inputs = instance.attributes.get('input');
        const inputStoichiometry = new Map<any, number>();
        if (inputs) {
            for (let input of inputs) {
                // createPENode gurantees not duplicated PE node if input has the same dbId.
                // Therefore, we can set inputStoichiometry here.
                const inputNode = this.createPENode(input, cy, hyperEdge, utils.diagramService!);
                inputStoichiometry.set(inputNode, (inputStoichiometry.get(inputNode) || 0) + 1);
            }
        }
        // Create output nodes
        const outputs = instance.attributes.get('output');
        const outputStoichiometry = new Map<any, number>();
        if (outputs) {
            for (let output of outputs) {
                const outputNode = this.createPENode(output, cy, hyperEdge, utils.diagramService!);
                outputStoichiometry.set(outputNode, (outputStoichiometry.get(outputNode) || 0) + 1);
            }
        }
        // Catalysts
        const cas = instance.attributes.get('catalyst');
        const catalystNodes = [];
        if (cas) {
            for (let catalyst of cas) {
                const catalystNode = this.createPENode(catalyst, cy, hyperEdge, utils.diagramService!);
                catalystNodes.push(catalystNode);
            }
        }
        // Handle activators
        const activators = instance.attributes.get('activator');
        const activatorNodes = [];
        if (activators) {
            for (let activator of activators) {
                const activatorNode = this.createPENode(activator, cy, hyperEdge, utils.diagramService!);
                activatorNodes.push(activatorNode);
            }
        }
        // inhibitors
        const inhibitors = instance.attributes.get('inhibitor');
        const inhibitorNodes = [];
        if (inhibitors) {
            for (let inhibitor of inhibitors) {
                const inhibitorNode = this.createPENode(inhibitor, cy, hyperEdge, utils.diagramService!);
                inhibitorNodes.push(inhibitorNode);
            }
        }
        // Create a reaction node
        const reactionNode = this.createReactionNode(instance, utils, cy);
        hyperEdge.registerObject(reactionNode);
        // Create edges
        // See if we need an input hub node
        let inputHubNode: any = undefined;
        if (inputStoichiometry.size > 1) {
            inputHubNode = this.createHubNode(instance, cy, 'input');
            hyperEdge.registerObject(inputHubNode);
            // Create an edge from inputHubNode to reactionNode
            const edge = this.createEdge(inputHubNode, reactionNode, instance, 'INPUT', utils.diagramService!, cy);
            hyperEdge.registerObject(edge);
            // Reset the classes to suppress this trunk segment's own arrow/endpoint styling
            // (from 'consumption'), but keep 'incoming' - it has no visual effect of its own,
            // it only gates the edge[stoichiometry > 1].incoming stoichiometry-label rule, and
            // dropping it here would propagate into every future edit/collapse cycle (see
            // HyperEdge.createRoundSegmentEdgeForPath()), permanently hiding the stoichiometry
            // label for every input on this reaction.
            edge.classes(['reaction', 'input', 'incoming']);
            if (isDiseaseInstance(instance))
                edge.addClass(DISEASE_CLASS);
        }
        // Create edges
        inputStoichiometry.forEach((stoichiometry, inputNode) => {
            let edge = undefined;
            if (inputHubNode !== undefined)
                edge = this.createEdge(inputNode, inputHubNode, instance, 'INPUT', utils.diagramService!, cy);
            else 
                edge = this.createEdge(inputNode, reactionNode, instance, 'INPUT', utils.diagramService!, cy);
            edge.data('stoichiometry', stoichiometry);
            hyperEdge.registerObject(edge);
        });
        // Handle outputs
        let outputHubNode: any = undefined;
        if (outputStoichiometry.size > 1) {
            outputHubNode = this.createHubNode(instance, cy, 'output');
            const edge = this.createEdge(reactionNode, outputHubNode, instance, 'OUTPUT', utils.diagramService!, cy);
            // See the matching input-hub comment above: keep 'outgoing' for the same reason.
            edge.classes(['reaction', 'output', 'outgoing']);
            if (isDiseaseInstance(instance))
                edge.addClass(DISEASE_CLASS);
            hyperEdge.registerObject(outputHubNode);
            hyperEdge.registerObject(edge);
        }
        outputStoichiometry.forEach((stoichiometry, outputNode) => {
            let edge = undefined;
            if (outputHubNode !== undefined)
                edge = this.createEdge(outputHubNode, outputNode, instance, 'OUTPUT', utils.diagramService!, cy);
            else
                edge = this.createEdge(reactionNode, outputNode, instance, 'OUTPUT', utils.diagramService!, cy);
            edge.data('stoichiometry', stoichiometry);
            hyperEdge.registerObject(edge);
        });
        // create edges to catalysts
        for (let catalystNode of catalystNodes) {
            const edge = this.createEdge(catalystNode, reactionNode, instance, 'CATALYST', utils.diagramService!, cy);
            hyperEdge.registerObject(edge);
        }
        for (let activatorNode of activatorNodes) {
            const edge = this.createEdge(activatorNode, reactionNode, instance, 'ACTIVATOR', utils.diagramService!, cy);
            hyperEdge.registerObject(edge);
        }
        for (let inhibitorNode of inhibitorNodes) {
            const edge = this.createEdge(inhibitorNode, reactionNode, instance, 'INHIBITOR', utils.diagramService!, cy);
            hyperEdge.registerObject(edge);
        }
        const newNodes = [...inputStoichiometry.keys(), ...outputStoichiometry.keys(), 
            ...catalystNodes, 
            ...activatorNodes,
            ...inhibitorNodes,
            reactionNode]
        // Here I just want to select edge related nodes, including reaction node.
        // Otherwise, modification nodes added will be subject to draggin for unknown reason.
        // This is a temporary solution. We can find a better way to handle this in the future.
        // const newNodes = [reactionNode]
        if (inputHubNode !== undefined)
            newNodes.push(inputHubNode);
        if (outputHubNode !== undefined)
            newNodes.push(outputHubNode);
        const collection = cy.collection(newNodes);
        // De-select whatever
        cy.$(':selected').unselect();
        collection.select();
    }

    private createReactionNode(instance: Instance, utils: PathwayDiagramUtilService, cy: Core) {
        const reactionNodes: NodeDefinition = {
            data: {
                id: 'reaction_' + instance.dbId,
                // Also need reaction id to mark this as the reaction node.
                reactionId: 'reaction_' + instance.dbId,
                reactomeId: instance.dbId,
                // displayName: instance.displayName,
                width: 20,
                height: 20,
                graph: {
                    stId: instance.dbId + '',
                },
            },
            position: { x: 50, y: 50 },
            // A BlackBoxEvent is shown as an uncertain process, i.e. with a "?" inside
            classes: utils.diagramService?.reactionTypeMap.get(
                instance.schemaClassName === 'BlackBoxEvent' ? 'uncertain' : 'transition'),
        };
        const reactionNode = cy.add(reactionNodes)[0];
        if (isDiseaseInstance(instance))
            reactionNode.addClass(DISEASE_CLASS);
        return reactionNode;
    }

    private createHubNode(instance: Instance,
        cy: Core,
        type: string // input or output
    ) {
        const nodeId = instance.dbId + "_" + type;
        const node : NodeDefinition = {
            data: {
                id: nodeId,
                reactomeId: instance.dbId,
                graph: {
                    stId: instance.dbId + ''
                }
            },
            // Flag this as an edge point node
            classes: ['reaction', type === 'input' ? INPUT_HUB_CLASS : OUTPUT_HUB_CLASS, EDGE_POINT_CLASS]
        };
        const hubNode = cy.add(node)[0];
        if (isDiseaseInstance(instance))
            hubNode.addClass(DISEASE_CLASS);
        return hubNode;
    }

    // TODO: How to calculate the size of the node to wrap all text?
    createPENode(pe: Instance, cy: Core, hyperedge: HyperEdge | undefined, service: DiagramService) {
        // Common cofactors (ATP, water, etc.; see UNSHARED_ENTITY_NAMES) get a node of their own in each
        // reaction that uses them, so that they don't tie every reaction into one knot; any other entity,
        // including other small molecules, gets one node shared by all reactions. Within a reaction the
        // node is still shared, so convertReactionToHyperEdge() can count stoichiometry.
        if (isUnsharedEntity(pe)) {
            const reactionNode = hyperedge?.getRegisteredNodeForEntity(pe.dbId);
            if (reactionNode)
                return reactionNode;
        }
        else {
            // Check if this node has been created already
            // In the old pathway diagram, PE nodes have their own ids based on the order
            // To make it backward compatible, we do the search like this
            let exitedNode = cy.nodes().filter(node => node.data('reactomeId') === pe.dbId);
            if (exitedNode.length > 0) { // Always returns something
                // The node may have been drawn before the entity's disease attribute was set
                if (isDiseaseInstance(pe))
                    exitedNode.addClass(DISEASE_CLASS);
                // Just register it regardless it has been registered before.
                // Let hyperedge handle duplication
                if (hyperedge) // During editing
                    hyperedge.registerObject(exitedNode[0]);
                return exitedNode[0];
            }
        }
        // This is kind of arbitray
        const newNode = this.createNodeForInstance(pe, cy, service);
        if (hyperedge)
            hyperedge.registerObject(newNode);
        return newNode;
    }

    private createNodeForInstance(inst: Instance, 
                                  cy: Core, 
                                  service: DiagramService, 
                                  id: string|undefined = undefined,
                                  needFormatLabel: boolean = true) {
        if (!id)
            id = getFreeNodeId(inst.dbId, cy);
        const node: NodeDefinition = {
            data: {
                id: id,
                reactomeId: inst.dbId,
                displayName: inst.displayName, // Set the name temporarily
                width: RENDERING_CONSTS.DEFAULT_NODE_WIDTH, // both width and height will be updated.
                height: 50,
                graph: {
                    stId: inst.dbId + '' // Use reactome id for the time being
                }
            },
            // Have to make a copy
            position: {
                x: RENDERING_CONSTS.INIT_POSITION.x,
                y: RENDERING_CONSTS.INIT_POSITION.y
            }
        };
        const newNode = cy.add(node)[0];
        const font = this.getFontStyle(newNode);
        if (needFormatLabel) {
            const { label, width, height } = this.getNodeLabelAndDimensions(inst,
                font,
                RENDERING_CONSTS.DEFAULT_NODE_WIDTH);
            newNode.data('width', width);
            newNode.data('height', height);
            newNode.data('displayName', label);
        }
        // Apparent there is no compartment mapping
        if (inst.schemaClassName === 'Compartment')
            newNode.addClass('Compartment');
        else {
            const nodeType = this.getNodeType(inst);
            const classes = service.nodeTypeMap.get(nodeType);
            if (classes)
                classes.forEach((cls: string) => newNode.addClass(cls));
            else
                console.warn(`instance-converter: no nodeTypeMap entry for node type "${nodeType}" (schemaClass "${inst.schemaClassName}"); node will use default styling.`);
        }
        if (inst.schemaClassName === "RNADrug")
            newNode.addClass("drug");
        if (inst.schemaClassName !== 'Compartment' && isDiseaseInstance(inst))
            newNode.addClass(DISEASE_CLASS);
        
        // Create modification nodes for TranslationalModification
        this.createModificationNodes(inst, newNode, cy);
        
        return newNode;
    }

    private createModificationNodes(inst: Instance, parentNode: any, cy: Core) {
        // Only create modification nodes for TranslationalModification
        const refSchemaClass = inst.attributes?.get('refSchemaClass');
        if (refSchemaClass !== 'ReferenceGeneProduct' && inst.schemaClassName !== 'EntityWithAccessionedSequence') {
            return;
        }
        
        const hasModifiedResidue = inst.attributes?.get('hasModifiedResidue');
        if (!hasModifiedResidue) {
            return;
        }
        
        // Convert to array if it's not already
        const modifiedResidues = Array.isArray(hasModifiedResidue) ? hasModifiedResidue : [hasModifiedResidue];
        
        const parentWidth = parentNode.data('width');
        const parentHeight = parentNode.data('height');
        const parentPos = parentNode.position();
        const parentX = parentPos.x;
        const parentY = parentPos.y;
        
        // filter modified residues that do not have psiMod attribute or label
        const validModifiedResidues = modifiedResidues.filter((modifiedResidue: any) => {
            if (!modifiedResidue || !modifiedResidue.dbId) {
                return false;
            }
            const psiMod = modifiedResidue.attributes?.get('psiMod');
            return psiMod && psiMod.attributes?.get('label');
        });
        // Distribute nodes around the rectangle perimeter
        // Calculate the perimeter of the rectangle
        const perimeter = 2 * (parentWidth + parentHeight);
        const spacing = perimeter / validModifiedResidues.length;
        
        // Create a node for each modified residue
        validModifiedResidues.forEach((modifiedResidue: any, index: number) => {
            const psiMod = modifiedResidue.attributes?.get('psiMod');
            let label = psiMod.attributes?.get('label') ?? '';
            
            // Create a small node for the modification
            const modNodeSize = 20; // Small circular node
            
            const distanceAlongPerimeter = spacing * index + Math.random() * spacing * 0.3;
            let modX, modY;
            
            // Calculate position on rectangle perimeter
            if (distanceAlongPerimeter < parentWidth) {
                // Top edge
                modX = parentX - parentWidth / 2 + distanceAlongPerimeter;
                modY = parentY - parentHeight / 2;
            } else if (distanceAlongPerimeter < parentWidth + parentHeight) {
                // Right edge
                modX = parentX + parentWidth / 2;
                modY = parentY - parentHeight / 2 + (distanceAlongPerimeter - parentWidth);
            } else if (distanceAlongPerimeter < 2 * parentWidth + parentHeight) {
                // Bottom edge
                modX = parentX + parentWidth / 2 - (distanceAlongPerimeter - parentWidth - parentHeight);
                modY = parentY + parentHeight / 2;
            } else {
                // Left edge
                modX = parentX - parentWidth / 2;
                modY = parentY + parentHeight / 2 - (distanceAlongPerimeter - 2 * parentWidth - parentHeight);
            }
            
            const modNode: NodeDefinition = {
                data: {
                    id: `mod_${inst.dbId}_${modifiedResidue.dbId}`,
                    reactomeId: modifiedResidue.dbId,
                    displayName: label,
                    width: modNodeSize,
                    height: modNodeSize,
                    // The parent's reactomeId (dbId) -- used by the diagram content validator for
                    // its own database-identity checks (does this EWAS have this residue).
                    nodeReactomeId: parentNode.data('reactomeId'),
                    // The parent's own small internal cytoscape node id -- used by the backend
                    // export converter (CytoscapJSToRenderableDiagramConverter.handleModifications)
                    // to unambiguously identify which drawn occurrence this modification belongs
                    // to, since the same reactomeId can legitimately be drawn more than once in one
                    // diagram (e.g. ATP), which nodeReactomeId alone can't distinguish.
                    nodeId: parentNode.data('id'),
                },
                position: {
                    x: modX,
                    y: modY
                }
            };
            
            const newModNode = cy.add(modNode)[0];
            newModNode.addClass('Modification');
        });
    }

    private generateRenderableName(displayName: string) {
        // Get rid of the compartment name
        const index = displayName.lastIndexOf('[');
        if (index > 0) {
            displayName = displayName.substring(0, index).trim();
        }
        // By adding \u200b, cytoscape.js will break the labels there (some of them)
        // However, we'd like to have a fine control, therefore, we break up the display name
        // by ourselves.
        // displayName = displayName.replace(this.WORD_WRAP_RE_G, "$1\u200b");
        return displayName;
    }

    /**
     * This is based on the Java version: For EWAS, the node type is determined by
     * its refType, which is provided by the server side code.
     * @param inst 
     */
    private getNodeType(inst: Instance): string {
        const schemaClass = inst.schemaClassName;
        if (schemaClass === "SimpleEntity")
            return "Chemical";
        if (schemaClass === "RNADrug")
            return "RNA"; // For the time being
        if (schemaClass === "EntityWithAccessionedSequence") {
            // Suppose attributes should be a map. Here we are lazy: have not transferred it 
            // when query the server.
            let refSchemaClass = undefined;
            if (inst.attributes)
                refSchemaClass = inst.attributes.get("refSchemaClass");
            if (refSchemaClass) {
                if (refSchemaClass === "ReferenceGeneProduct")
                    return "Protein";
                if (refSchemaClass === "ReferenceDNASequence")
                    return "Gene";
                if (refSchemaClass === "ReferenceRNASequence")
                    return "RNA";
            }
            return "Entity";
        }
        if (schemaClass === 'OtherEntity' || schemaClass === 'GenomeEncodedEntity')
            return "Entity";
        if (schemaClass === 'DefinedSet' || schemaClass === 'CandidateSet')
            return "EntitySet";
        if (schemaClass === 'Pathway' || schemaClass === 'CellLineagePath' || schemaClass === 'TopLevelPathway')
            return 'ProcessNode';
        if (schemaClass === 'Compartment')
            return 'Compartment';
        return schemaClass;
    }

    createEdge(source: any,
        target: any,
        instance: Instance,
        type: string,
        digramService: DiagramService,
        cy: Core) {
        const edge: EdgeDefinition = {
            data: {
                id: source.id() + digramService.edgeTypeToStr.get(type) + target.id(),
                source: source.id(),
                target: target.id(),
                reactomeId: instance.dbId,
                graph: {
                    stId: instance.dbId + '',
                }
            },
            classes: digramService.edgeTypeMap.get(type)
        };
        const newEdge = cy.add(edge)[0];
        // Every segment of a disease reaction is red, as in the diagrams the library renders
        if (isDiseaseInstance(instance))
            newEdge.addClass(DISEASE_CLASS);
        return newEdge;
    }

    measureTextWidth(text: string, font: string): number {
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        if (!context) {
            throw new Error('Canvas context not available');
        }
        context.font = font;
        return context.measureText(text).width;
    }
    
    measureTextHeight(font: string): number {
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        if (!context) {
            throw new Error('Canvas context not available');
        }
        context.font = font;
        const metrics = context.measureText('M'); // Use 'M' to approximate the height
        return metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
    }
    
    private breakTextIntoLines(text: string, font: string, maxWidth: number): { lines: string[], width: number, height: number } {
        const words = text.split(RENDERING_CONSTS.WORD_WRAP_RE);
        const lines: string[] = [];
        let currentLine = words[0];
        let maxLineWidth = 0;
    
        for (let i = 1; i < words.length; i++) {
            const word = words[i];
            const width = this.measureTextWidth(currentLine + word, font);
            if (width < maxWidth) {
                currentLine += word;
            } else {
                lines.push(currentLine);
                maxLineWidth = Math.max(maxLineWidth, this.measureTextWidth(currentLine, font));
                currentLine = word;
            }
        }
        lines.push(currentLine);
        maxLineWidth = Math.max(maxLineWidth, this.measureTextWidth(currentLine, font));
    
        const lineHeight = this.measureTextHeight(font);
        const totalHeight = lines.length * lineHeight;
    
        return { lines, width: maxLineWidth, height: totalHeight };
    }
    
    private getNodeLabelAndDimensions(pe: Instance, font: string, maxWidth: number): { label: string, width: number, height: number } {
        const text = this.generateRenderableName(pe.displayName!);
        let { lines, width, height } = this.breakTextIntoLines(text, font, maxWidth);
        // The following code is modified from Java curator tool codebase: Node.initBounds(Graphics)
        width = width * RENDERING_CONSTS.WIDTH_RATIO_OF_BOUNDS_TO_TEXT + RENDERING_CONSTS.NODE_BOUND_PADDING;
        if (width < RENDERING_CONSTS.MIN_NODE_WIDTH)
            width = RENDERING_CONSTS.MIN_NODE_WIDTH;
        height = height * RENDERING_CONSTS.HEIGHT_RATIO_OF_BOUNDS_TO_TEXT + RENDERING_CONSTS.NODE_BOUND_PADDING;
        // Need bigger dimensions
        const extra_dim_classes = ['Complex', 'Pathway', 'CellLineagePath', 'TopLevelPathway'];
        if (extra_dim_classes.includes(pe.schemaClassName) && height < RENDERING_CONSTS.COMPLEX_MIN_HEIGHT)
            height = RENDERING_CONSTS.COMPLEX_MIN_HEIGHT;
        const label = lines.join('\n');
        return { label, width, height };
    }

    getFontStyle(node: any) {
        let fontSize = node.style('font-size');
        let fontFamily = node.style('font-family');
        let fontWeight = node.style('font-weight');
        let fontStyle = node.style('font-style');
        
        // Construct the font style string
        return `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;
    }
    

}